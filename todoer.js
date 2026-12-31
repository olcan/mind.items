const _todoer = _item('$id')
const _todoer_hash = _todoer?.deephash

// HOW THE LISTS BEHAVE, in the words the item's text had until 2026-11-25 (the owner: "its
// visible text should be simplified significantly"). The text now has the short version and
// the two tables the commands' and the macro's forms; this is the reference:
// Blank lines split this block so js_table() does not repeatedly rescan it as one attached comment.

// - Delegate a todo to the vault agent by dragging it to the widget's agent bin (or `/delegate`;
//   `/delegate text` creates `#todo text` and delegates it, a `#todo` first word kept as written);
//   it moves to the delegated list below the main one, and comes back when the agent hands it back
//   (design: the vault's `notes/design/mind_task_agents.md`); a delegated row's mark shows its
//   bare age (with a drawn clock, in the snooze orange, when a wake is armed) and carries the full status line first in its tooltip.

// - A pinned item created before the delegated list exists shows only the main widget: add
//   `todoer_widget({delegated: true})` below it (new pins carry both).

// - A todo whose first line holds a standalone point token (`3p`, `+3p`, `-2p`, `0.5p`, `0p`;
//   first token on line 1 alone) shows a small score mark (`+3`, `-2`, `0`; pastel green for
//   positive, pastel red for negative, untinted for zero) on its row (with the score token omitted
//   from the row's words while the item text stays untouched) and at the upper right of its
//   targeted item (beside the snooze time when snoozed, or alone when not).

// - `#site #todo Choose a site #decision` (trailing `#decision` on line 1, or before a final score)
//   shows a decision pill (a violet fork glyph, with `decision` as its title) and ranks ahead of
//   same-day scored outcomes. An optional whitespace-delimited `(stake:<num>)` or
//   `(stake:<num>,odds:<pct>%)` group immediately before `#decision` on line 1 — lowercase `stake:`
//   with an unsigned finite decimal of at most two fractional digits (`0`, `0.3`, `0.34`, `1.20`)
//   up to ceiling `900719925474.09` (requiring safe `hundredths * 100` so integer `stake * chance`
//   stays safe), optional `,odds:<pct>%` with a whole percentage `0`–`100`, no internal spaces, no
//   duplicate or conflicting group, outside masked code/links/tags/inert/comments — shows the
//   stake formatted to two fractional digits beside the fork (accessible name `Decision stake 0.49
//   points`), shows `odds` when present as a second `.score` mark beside it (`14%`, `role="img"`,
//   title and accessible name `14 percent chance of coming up`; no second mark without `odds`),
//   omits the accepted group from row words alone, and ranks measured decisions by descending
//   integer `stake * chance` (100% when `odds` omitted, explicit 0% kept) then descending plain
//   `stake` ahead of bare decisions within each local return day. Quote handling is conservative
//   (no prose quotation parser): a directly quoted group is rejected, and an earlier unmasked
//   standalone `(stake:...)` or `(odds:...)` on line 1 counts as a duplicate (use inline code for
//   examples). Any malformed, signed, out-of-range, duplicate, conflicting, misplaced, or unbuilt
//   group leaves the decision bare under the legacy interpretation, keeping its literal text in
//   the item (shown on the row only when the original snippet includes it, while a prefix row
//   still ends at `#todo` and preserves its prefix side).

// - `#todo Will the permit arrive? (ask:0.20,swing:1.20)` (a whitespace-delimited
//   `(ask:<num>,swing:<num>)` pair at the trimmed end of line 1 on a todo that holds neither a
//   point score nor a decision and no actual line-1 `#decision` tag — lowercase keys, fixed order,
//   unsigned finite decimals with at most two fractional digits up to ceiling `900719925474.09` on
//   each field, no internal spaces, no earlier conflicting `(ask|swing|stake|odds):` opener on the
//   masked prefix, same blocked lines, HTML exclusions, and masking as the stake reader) joins the
//   scored snoozed half even at zero (`0/0`), omits the accepted pair from row words alone, paints
//   two `.score` marks in every widget where the todo appears (`mark.score.ask` `? 0.20`,
//   `role="img"`, `Question, value of knowing 0.20 points`, followed by `mark.score.swing` `1.20`,
//   `role="img"`, `Swing 1.20 points`), and ranks in the scored snoozed list with measured
//   decisions by integer `ask * 100` descending then plain `swing` descending (no type preference
//   on exact ties). Exception to date-first: a question snoozed with the exact `SNOOZE_SOMEDAY`
//   sentinel (`Number.MAX_SAFE_INTEGER`) ranks above every dated day (including overdue dates),
//   while dated questions keep their local day, ordinary Someday rows stay behind dated days, and
//   mixed, unscored, delegated, and main order stay unchanged. Invalid, partial, vetoed, or
//   mixed-role pairs stay literal wherever the original snippet includes them.

// - `#todo Permit approved (hinge:0.69)` (a whitespace-delimited `(hinge:<num>)` group at the
//   trimmed end of line 1 on an answered question that holds no point score (`0p` included), no
//   decision or actual line-1 `#decision` tag, no ask pair, and no earlier unmasked standalone
//   `(hinge|ask|swing|stake|odds|pull|for):` opener on the masked prefix — lowercase key, unsigned
//   finite decimal with at most two fractional digits including `.5` and zero up to ceiling
//   `900719925474.09`, no internal spaces, same blocked lines, HTML exclusions, and pull's URL and
//   tag masking — recording the largest absolute move of the decision gap across complete one-part
//   alternative answers, rounded once) joins the scored snoozed half even at zero (`(hinge:0)`),
//   omits the accepted group from row words alone, and paints one `mark.score.hinge` in every
//   widget where the todo appears (`Ans 0.69`, `Ans 0.00` at zero, `role="img"`, title and
//   accessible name `Answered. Changing one answer moved the decision gap by up to 0.69 points in
//   the scenarios tested, rounded.`, capped with a trailing ellipsis at `10.1ch` at every width,
//   no secondary mark or new colour). Within each local return day (and within ordinary Someday or
//   malformed buckets), answered questions rank after measured decisions and asks and before bare
//   `#decision` rows and scored outcomes by descending stored hundredths (`plain = 0`, then
//   instant and ordinal `saved_id ?? id` ties); Someday answers stay behind dated days (only
//   Someday asks rise above dated days), and mixed snoozed, unscored, delegated, main order, saved
//   state, selection, logs, and target badges stay unchanged. Trailing `(hinge:...)` makes an
//   earlier ask nonterminal and rejects both; in reverse order the terminal ask still wins;
//   invalid, vetoed, or conflicting groups stay literal wherever the original snippet includes
//   them.

// - `#todo Open on time 3p (pull:0.63,for:lease)` (a whitespace-delimited
//   `(pull:<num>,for:<name>)` group at the trimmed end of line 1 on a scored outcome, `0p`
//   included, with a single surviving unmasked point token, no decision or actual line-1
//   `#decision` tag, and no earlier conflicting `(pull|for|ask|swing|stake|odds):` opener on the
//   masked prefix — lowercase keys in order, no internal spaces, optional ASCII sign and decimal
//   with at most two fractional digits up to ceiling `900719925474.09` within the points
//   magnitude after rounding to hundredths (`|score| >= (c - 0.5) / 100`), and `for:` lowercase
//   ASCII alphanumeric words separated by single hyphens up to 40 characters total with the whole
//   word `vs` reserved, grammar unchanged) omits the accepted group from row words alone and paints
//   `mark.score.pull` before the paired points mark (`role="img"`, `Score plus 3 points` / `Score
//   minus 3 points` / `Score 0 points`) in every widget where the outcome appears: a positive pull
//   (unsigned or explicit `+`, rendered alike) shows `0.63 lease` (hyphens as spaces; `role="img"`,
//   title and accessible name `Pull 0.63 points toward lease`), a legacy negative pull shows
//   `Δ -0.63` (`Pull minus 0.63 points away from lease`), and every zero (bare or signed) shows
//   `Δ 0.00` alone (`Pull 0.00 points, neutral at displayed precision`), capped with a trailing
//   ellipsis (`10.1ch` at every width). A positive pull favors the named
//   option, a negative pull favors its rival (away from the named option), and `0.00` is neutral;
//   `Δ` always means the difference between choices, never a change since a last run. Display-only:
//   membership, rank (descending signed points), saved order, selection, logs, and the target badge
//   stay unchanged; rejected groups stay literal wherever the original snippet includes them.

// - Snooze a todo by dropping it on the widget's snooze bin and picking a time; a snoozed list
//   (`todoer_widget({snoozed: true})`, optionally filtered with `scored: true` or `scored: false`)
//   shows them until their time, each row starting with a coarse mark of the time left in the
//   snooze orange (rounded up, `3y9d` or `3y` beyond a year, `∞` for someday with `someday` as
//   its tooltip and accessible name, tooltip giving the end time for dated snoozes; a
//   targeted snoozed todo shows the same mark above its item), and a drop on its
//   snooze bin brings one back now. A snoozed todo comes back at its time: within about a second while the
//   account's most recently used tab (the one that brings todos back) is visible, within about a
//   minute while that tab is hidden (Chrome wakes a hidden tab about once a minute; Safari wakes it
//   less often the longer it stays hidden, not measured), and two minutes after the device wakes
//   from sleep or the tab from a freeze (the tab first lets its copies catch up); if that tab is on
//   a device that went to sleep, a tab you focus takes over at once (on a phone or a tablet, within
//   a minute of your first touch or key press there), an unattended one within about three minutes.
//   Check **notify on unsnooze** in the snooze dialog (it starts unchecked) for a desktop
//   notification when the snooze time comes (`[unsnoozed]` and the todo's text, kept on screen
//   until you click it, which opens the todo; one per device, from the window you used last). The
//   box is that todo's own opt-in, whatever `/notify` is set to; checking it asks this device's
//   permission if the browser never asked, and a small note under it says where this device's
//   permission is not granted (every device whose permission is granted shows the notification). A
//   todo you bring back by hand, or one the agent hands back before its time (on a device that sees
//   the hand-back before then), shows no such notification. The snooze dialog opens with the last
//   choice lit (kept on this device), so `s` then `Enter` repeats it.

// - A group of todos goes to "someday" at one press of a link in the group's own todo:
//   `snooze_group` (below) says which todos are a group's, and gives the link's form.

// - `/notify on` asks for desktop notifications when a task comes back to the main list waiting on
//   you (`question`, `blocked`, `proposal`, `budget`, `done`), when a vault or task chat gets the
//   agent's reply (`reply`), and when an agent creates or edits an item with the item tool (`item`,
//   stamped into the todoer's own store; when a tab opens, it skips writes it already knows about,
//   and a tab that opens from its cache can still notify you about a recent write that arrives
//   afterward; for an item that carries an agent's mark, the ring the `#vault` item puts on an
//   item an agent is about to act on, the notification waits until that ring has gone, so it
//   never comes for an item that is still being written): one per device, from the window you
//   used last, shown through the app's service
//   worker so it outlives a page reload (falling back to a page notification when no worker with
//   click relay is active), kept on screen until you click it (the click focuses the window that
//   takes it — waiting if a window is reloading — or opens the app and selects the item or chat);
//   an existing saved set from before `item` existed lacks it until you run `/notify on` (or
//   `/notify on item`) again; `/notify on taken` adds a reason (`interrupted`, `taken`, `checkin`
//   for a delegated todo whose agent has something for you to look at while it goes on working, or
//   `all`) and asks the permission too (the way to grant a second device without resetting a custom
//   set, since `/notify on` alone resets it to the seven), `/notify off done` removes one, `/notify
//   off` turns them off everywhere (a todo snoozed with **notify on unsnooze** keeps its own),
//   `/notify test` shows one, `/notify test [item]` shows a sample notification for that item five
//   seconds later (time to switch to another window), delivered and clicked as a real one is: its
//   click selects the item, it comes from this window whichever is elected and whatever `/notify`
//   is set to, and a real event's can differ in its bracket word and in whether it stays on screen,
//   `/notify` shows the setting and this device's permission. After an update of this item, reload
//   every open tab that takes part: a tab keeps the notifier and click listener it started with
//   until then.

// - A vault or task chat whose last turn is the agent's reply (since this list began in the
//   account) shows in the main list with a `reply` bell, its name and the reply's first line. Click
//   the row to open the chat, or click the bell (or drop the row on the done bin) to clear the row
//   without changing the chat's text; answering in the chat clears it too, and a later reply brings
//   it back. On such a row, the cancel bin deletes the chat after asking; the snooze and agent bins
//   are for todos and put the row back (add `#todo` after the chat's name to make it one). A chat
//   that became a todo shows the start of its first user turn after its name, and selecting its row
//   marks that stretch on the item for editing.

// - A non-todo item an agent wrote with the item tool (past this kind's baseline in the account,
//   within the stamp map's latest hundred items) shows in the main list with an `item` bell, its
//   name and its first line until cleared (`b`, the bell, or the done bin), edited, or evicted by
//   newer stamped items; a chat that waits both ways keeps its `reply` row. On a waiting reply's
//   row, where it shows the reply's first line as written (cut at most at its end), wiki links
//   outside inline code open as links (clicking one opens the file without selecting the row)
//   while tags, markdown links, addresses, and markup stay plain text (wiki links skip inline code
//   on todo rows too, decided before clipping and left opaque to later passes); an `item` row's
//   line stays plain text.

// - A todo that came up for you carries a bell with its kind (its reason in the main list, or
//   `checkin` on a delegated todo whose agent checked in while going on working). The bell stays
//   even after a check-in's marker returns to working; click the bell to clear it while keeping the
//   row (delegating or snoozing clears it too), and it rings again if the todo comes up another
//   time; a ringing bell unsnoozes a snoozed todo (primary tab, no unsnooze reminder).

// - Selecting a listed item — or any todo whose list is not on the page — shows buttons for its
//   list's bins (and its bell, where it carries one; a reply's row shows only **up**, **down**, and
//   its **bell**, with none of the bins' buttons, telling a notification from a todo — dropping it
//   on the done or cancel bin still works as before); every selected saved item also shows a
//   **history** button (right after its bell where it has one, otherwise before the bins, or alone
//   for an item outside the lists) where the pusher is on with a destination, opening the pusher's
//   commit-history address without clearing or selecting anything,
//   on the key buttons item's bar (or on a second row above the bar's left end in a narrow window
//   and on a phone; without that item, at the page's lower left). A press does what a drag to that
//   bin does, except that the delete button always asks first (refused while text typed in the
//   item's open editor is not saved). A deletion of an item that has items under it, by drag or by
//   button, asks the app's own question about them instead: the item alone, its whole subtree, or
//   nothing (since 2026-11-30). After an action via a keyboard shortcut or a tool bar button that
//   takes a row out of its list, the next row is selected (or the one before it after the last
//   row; with no row on the page, the todo stays selected and its buttons update for its list now).
//   Dropping a row on a bin or the do-not-disturb row no longer selects a neighbour (since 2026-12-07);
//   after a deletion the app itself still backs the box up to the parent's label, or clears it.

// - **Up** and **down** buttons show whenever a mounted list holds a row — also with no selection
//   and for a selected item without a row (beside its **history** button where it has one, since
//   2026-12-07) — and plain **`k`** and **`j`** do the same when no field has the focus: they cycle
//   in page order through every row of every mounted list, each item once at its first place,
//   wrapping at the ends (with no row selected, **`j`** / **down** selects the first row and
//   **`k`** / **up** the last; the two buttons are dimmed only where their press would select
//   nothing). With
//   a listed row or any todo selected and no field focused, plain keys press the buttons it has
//   (shown in their tooltips, once per press while held): **`a`** delegates to the agent, **`d`**
//   marks a todo done, **`s`** snoozes (or unsnoozes when snoozed), **`x`** deletes after asking,
//   **`b`** clears its bell, **`h`** opens the selected saved item's history (for any item, where
//   the pusher has a destination), and **`u`** takes it back from the agent. Because a
//   waiting row has no bin buttons, none of the bin keys (`a`, `d`, `s`, `x`, `u`) act on it and
//   **`b`** clears it; any key it does not take goes on to any prior key hook.

// - With a second window of the app open, **`w`** (or the two-panes button) links them: a window
//   without a target stays the list, keeping its query and scroll while marking the row of the item
//   the other window shows and acting on it through its buttons and keys; a window with a target
//   keeps its own target (if the other window has none, a row selection here opens here and moves
//   the other's mark); if both windows have targets, selecting a row gives this window's target up
//   (to the default list query, or the empty query when that tag names a single item; for a
//   nonempty release query Back returns to a finalized target while a typed, unfinalized target is
//   replaced with no step, and for the empty release query clearing a shown target makes and
//   finalizes a new step even from a typed, unfinalized target) and shows the item in the other;
//   if neither has a target, the window selected in stays the list. **`w`** in either window ends
//   the link.

// - **`z`** (or the moon button) toggles do-not-disturb for THIS device (`{ on, at }` in
//   `localStorage` keyed by account; nothing written to the mode's own account store; sibling
//   windows follow via `storage` and fresh decision reads; the moon button asks for the direction
//   it was drawn with): while on, a main list hides (and counts on a fixed orange first row,
//   click to turn off) only rows that BOTH ask for attention (a waiting row, a ringing bell, or
//   a `wake: { by: 'timer', at }` deadline wake matching `unsnoozed`; never a matching
//   `by: 'owner'` manual wake or a pending take-back) AND were neither drawn by this list on its previous draw nor given a
//   saved place under any configured mounted main list of the pinned item (or no configured main
//   list has a saved order yet at first draw). A saved place does not count for a todo that
//   carries the record of its unsnooze (`snoozed: 0` beside `unsnoozed`): the order keeps the id
//   of a todo whose leaving no tab saw. A todo held by a widget for a matched timer wake stays
//   held for that pin and widget id during the same mode activation (`at`) while its record stays
//   that timer wake or an order save's cleared `{ snoozed: 0 }` (no `unsnoozed` or `wake`),
//   unless a take-back is pending; a different record (such as a take-back elsewhere, a manual
//   wake, a mismatched timestamp, or an explicit wait applied on top) follows its own rule, and a
//   reload, a new widget id (including a pin edit that changes its macro hash), an off/on cycle,
//   or a clear before the widget's first eligible draw starts fresh. An explicit wait (the snooze dialog's moon button, which
//   turns the mode on if off, or a drop on the orange row while on) marks a current main-list todo
//   with `wake: { by: 'wait', at }` matching `unsnoozed` (`snoozed: 0`, no `notify`, no snooze
//   count) and holds it despite prior membership or saved order unless a take-back is unacknowledged.
//   The owner's own todos, edits, take-backs, and
//   refused/failed delegations stay shown. The unsnooze sweep runs normally; automatic desktop
//   alerts are suppressed here without replay.

// - Voice (experimental): offered when `window._voice` is a function and the selected item has a
//   spoken inert section read from the app's cached scan (`window.__item(id).vaultScan.candidates`).
//   A valid section is a candidate with `canonical === true` and a string `value`, using that
//   decoded `value` (frames inside log blocks, unframed, unclosed, and non-canonical candidates are
//   not valid). Where the accessor, scan, or candidates are missing, or any candidate's `source` is
//   not `item.text.slice(start, end)`, voice is not offered and nothing is called. Candidates are
//   read once per press, and at a draw only as far as the offer needs. Spoken section (`text`): the
//   last valid section whose first line is exactly `agent`, without that first line; if none, the
//   last valid section whose first line is neither `parent` nor `request`, whole; if none, voice is
//   not offered (a one-line section of only such a word has no body and is not a target). Click the
//   speaker button (placed after `history`, else first among extra buttons; a late-attached
//   `window._voice` appears on the next draw) or press plain **`v`** (no modifier, no focused field,
//   once per press while held). While any call is recorded, **`v`** stops it and counts as the rows'
//   key before testing whether a new call could start.
//   While off, `voice` is left out after `talk` when room is short (`optional: true` after `talk`
//   and before `dnd` in the strip; after `talk` and before `dnd` and `history` in the own toolbar). While on for the
//   selected item, it is the stop (not optional in the strip; last of the three after `dnd` and
//   `history` in the own toolbar). Where the own toolbar or the strip hides the voice button or its
//   bar (or clips the button outside the viewport in the strip) while a call is under way, the call
//   is stopped. A call ends when its returned promise settles (a rejection or synchronous throw
//   warns once), or aborts on the button or **`v`**, `Escape`, selection change to another item or
//   none, loss of the spoken section or `window._voice` at the next draw, loss of a visible stop,
//   or a change of the list's code noticed at the next draw or the next key (never at once). When
//   an `Escape` stops this run's call (also after a code hash change, without a draw), whether it
//   may be taken is decided before the stop: no modifier held, `window._modal_visible` is a
//   function returning false without throwing, and focus is not in a field (`_in_field`). If so, a
//   one-shot bubble-phase `keydown` listener on `document` takes that same event object
//   (`preventDefault` and `stopImmediatePropagation`) and arms the capture guard for its `repeat`
//   keydowns (until the next other keydown, keyup or blur) only when it reaches `document` with
//   `defaultPrevented` still false, so any handler under `document` that stops propagation or
//   prevents the default keeps it while the app's window bubble handler does not see an unclaimed
//   key; any other keydown clears the waiting listener untouched. Elsewhere `Escape` (and any
//   non-`Escape` that stops a stale call) goes on untouched. The rule on a visible stop
//   does not cover three cases: with
//   linked windows the strip of the window that started the voice is hidden by the app's own style
//   while the other window has the focus, and the voice goes on; the strip's check looks at the
//   window's width alone; at a width where the list's own toolbar cannot show the stop, **`v`**
//   still calls the function, and that call is ended at the next draw. Nothing is promised about a
//   closing tab. Each start calls `window._voice` once with a plain object holding twelve members:
//   `item` (`{ id, saved_id, label, name }`, `null` where absent), `text` (spoken section as above),
//   `value` (the spoken candidate's canonical value, first line included, or `null`),
//   `sections` (every valid section in the order of the text, decoded, first line included),
//   `asked` (array of strings: for every valid section whose first line is exactly `request` or
//   `parent` and whose text after that line holds more than white space, the text after the first
//   line, in the order of the text; empty array when none), `own` (the text elsewhere in the note: raw
//   text without any candidate's range, valid or not, and without the one line break that follows a
//   range, trimmed; it can hold log lines and more, not only the owner's words), `context` (the
//   levels of the label that are notes of their own, nearest first, each `{ id, label, text }`,
//   resolved from `item.ancestors` via silent `_item`; levels naming no unique item are skipped;
//   the app's wider rule for items carrying the hidden context tag at `index.svelte` near line 3535
//   is not rebuilt here), `background` (fixed notebook description), `prompt` (one string, the
//   template with its slots filled), `element` (`null` where the selection is the other window's —
//   linked and this window has no target of its own — else `item.elem` or `null`), `section` (the
//   spoken section's own frame in this window's drawing of the item: when `element` is an element,
//   the unique descendant whose `data-vault-marker` attribute equals the spoken candidate's
//   `marker`, compared in code without building a selector; `null` when none, several, or `element`
//   is `null`; a frame drawn closed has no visible text for a highlight), and `signal`
//   (`AbortSignal`). The prompt is built in one pass over the template (so slot names inside text
//   stay literal; missing slots are ignored; unknown brace names stay as written) using slots
//   `{label}` (label, else name, else empty string), `{background}`, `{text}`, `{asked}`, `{own}`,
//   `{sections}`, and `{context}`. An item whose label is a hash sign followed by `voice` with a
//   non-empty block named `prompt` (`read('prompt')`) replaces the default template at the next
//   press (looked up on every press, never kept). Bounds apply to `prompt` alone (`asked`, `own`,
//   `context`, and `sections` stay whole on the object) and are budgets of content: a cut adds its
//   `[cut]` line on top (following cut content, and leading `{sections}` when earlier ones are left
//   out), and the last section is always whole: `{asked}` entries separated by an empty line (or
//   `none` when empty), 4,000 characters cut at its end; `{own}` 4,000 characters cut at its end; `{context}` each item as
//   its label then its text, 1,500 per item, separated by an empty line, 6,000 total with farthest
//   left out first (or `none` when empty); `{sections}` in the order of the text separated by `---`,
//   12,000 total with the earliest left out first, whole sections only; `{text}` is never cut. Lines beginning
//   with `SHOW:` are a convention of the default template alone: the list does nothing with what
//   the function's model answers. A provider that draws its own playback controls sets
//   `window._voice.ownsControls === true`, which omits the two stops for a hidden or clipped
//   own button (`_voice_check_strip` and `_bin_buttons_room`) while keeping every other stop,
//   and omits the `voice` button on a touch device (`(pointer: coarse)`) while the voice panel's
//   pill is registered (`window._key_buttons_pill` with `name === 'voice'`; **`v`** still acts).
//   Also exposes `window._voice_ready` and `window._voice_press` (set in `_row_keys` and
//   `_on_welcome`, never throw): `_voice_ready(ref)` answers whether a reading of the selected item
//   (and, when `ref` with `id` and/or `saved_id` is given, that exact item alone) can start now
//   (`!window._todoer_voice && _voice_can(_voice_target())`, requiring applied and live MindBox
//   selections to agree), `_voice_press()` stops an active call unconditionally or starts a
//   reading of `_voice_target()`, `window._voice_section(id, value)` returns the visible
//   `[data-vault-marker]` frame whose unique canonical `_voice_cands` value matches `value` (or
//   `null`, setting nothing), and `window._voice_section.visible(el)` checks drawn visibility.

// - Voice chat (experimental): active while `window._voice_talk` is a function. `_talk_kind(item)` uses
//   `chatty` (`window._customize_child(item, label + '/0 ')` returns a non-empty string — a todo, a vault
//   chat, or any other uniquely named item meeting the hook's conditions) and `named`
//   (`item.saved_id` is set and `item.name` starts with a hash sign, the app's uniqueness flag): `follow`
//   if both, `name` when `chatty`, saved, not `named`, and `window._name_item` is a function (todos and
//   vault chats without a unique name), `new` if no
//   item or not `chatty`, else `held` (including missing/throwing hook; does nothing). Button `talk`
//   (`optional: true`, grey, after `history` else before the first fixed button) shows
//   on `follow`, `name` (asks for a name first) and `new` (starts a new voice chat), never `held`, and is
//   omitted on a touch device (`(pointer: coarse)`) while `window._key_buttons_pill` has `name === 'voice'`
//   (**`Shift+v`** still acts).
//   **`Shift+v`** (alone, outside a field, once while held, deduped on `window._todoer_talk_event` across
//   updates) or the button calls `window._voice_talk` once with `{ item }` (`null` for `new`, else `{ id,
//   saved_id, label, name }` plus optional `preview`, also on `text` calls); on `name`, calls `window._name_item(item.id)` once (guarded across evals by
//   `window._todoer_talk_naming`, cleared on settle; further presses taken and ignored) and calls
//   `_talk_press` with the reread item only if it resolves with a name while still selected as `follow`
//   (manual paths only; the notification talk action below uses `window._name_item_default` silently).
//   When `_talk_press` is called without `text`, it reads `window._voice_talk.selectionQuote()` when
//   offered (falling back to `window._selection_quote?.()` otherwise) synchronously and checks the
//   plain-quote allowlist. When the hook offers `selectionQuote`, an empty/rejected result is sent as
//   `quote: ''` so the hook treats it as final without re-reading; hooks without `selectionQuote` keep
//   the `{ item }` shape when empty and `{ item, quote }` when valid (never together with `text`).
//   `_talk_run` captures the snapshot once before opening `_name_item` on `name` and never reads again.
//   Throws/rejections logged once via `console.error`; leaves any active `window._voice` call alone.
//   Also exposes `window._voice_talk_target` and `window._voice_talk_name` (set in `_row_keys` and
//   `_on_welcome`, never throw/reject): `_voice_talk_target` returns `{ id, saved_id, label, name }` on
//   `follow` or `{ id, saved_id, label, name: null, unnamed: true }` on `name` when default naming is
//   possible (`_name_item_default`, no naming under way, current corpus, no resume hold), else `null`;
//   `_voice_talk_name` rechecks a fresh `_talk_target()` (unnamed with both matching IDs) immediately
//   before taking `window._todoer_talk_naming`, runs default naming under `_talk_notify_run`'s
//   conditions, and resolves to `{ id, saved_id, label, name }` or `null`.
//   Calls optional `window._voice_talk_target_changed?.()` once per applied selection change in
//   `__bin_buttons` and `_send_retire` (never throws; skipped while debounced or unchanged).
//   Also exposes `window._voice_talk_goto(id, opts)` (set in `_row_keys` and `_on_welcome`, never throws):
//   returns `false` on invalid/missing ids or fixed views, scrolls an already-targeted item into view
//   via `_notify_show_here(item, null)`, else opens locally (`_open_here` when `opts?.local`, used while
//   reading) or delegates to `_select_item(item)`.
//   Also exposes `window._voice_talk_selected`, `window._voice_talk_ensure_name`, and
//   `window._voice_talk_child_header` at the same two
//   places (never throw/reject, no dialogs, no item content written on selection): `_voice_talk_selected`
//   reshapes `_talk_target()` to `{ id, saved_id, name, label, canAutoName }` plus optional `preview`
//   (covering todos, vault chats, and saved uniquely named plain items accepted by `window._customize_child`)
//   (named targets require `_item(name, { silent: true })` to match both `id` and `saved_id`; unnamed
//   targets also require a writable, non-fixed, signed-in page, a matching saved item neither being edited
//   nor locked, and text short enough for the default prefix under `window._write_confirm_length.whole`,
//   giving `name: ''`, `canAutoName: true`, and `label` from `_talk_display_text` at 40 chars or `item`;
//   `null` otherwise; `preview` is `_talk_display_text` at 80 chars over `item.read()` cut at the last
//   newline in 2,000 units and before the line holding the first backtick fence or `<style`/`<script`
//   (declining comments, a bare CR or U+2028/U+2029, a cut text with a possible HTML tag opener, stray
//   role markers, and ambiguous `[status](...)` links): chat first user
//   turn without `[voice]`, todo's own line via `_todo_offset`/
//   `_marker_of` else line 1, or line 1, omitted when empty, repeating the name, or failing);
//   `_voice_talk_ensure_name(ref)` validates `ref` (`bad-ref`), rejects while naming
//   is under way (`busy`), looks up the saved item (`item-not-found`), checks the same name round-trip
//   for any `follow` item (returning `{ ok: true, id, saved_id, name, label }` without renaming, else
//   `cannot-name`), or awaits `_talk_name` and checks the returned name (`cannot-name` on failure).
//   `_voice_talk_child_header(item, childPrefix)` is synchronous, read-only, and never throws: returns
//   `null` when the supplied hash-prefixed candidate label already exists or has any surviving descendant
//   (case-insensitively at segment boundaries, duplicates included, keeping it off redraws), else returns
//   `window._customize_child(item, childPrefix)` when that is a non-empty string (todos, vault chats, and
//   uniquely named plain items accepted by the hook), else `null` (also when the hook is missing or throws).

// - Notification talk action (experimental): on `reg.showNotification` while the confirmed worker advertised
//   `talk: true` (`window._notification_click_talk === true`), `window._voice_talk` is a function with both
//   `supportsText === true` and `supportsBackgroundText === true`, the notebook is writable (`window._readonly`
//   is not set: a read-only page could not save the chat), and `data.item` matches a saved item whose
//   `saved_id === data.item`, adds action `talk` (`Talk about this`) and copies `reason` (only if 1 to 20
//   lowercase letters, and omitted when `facts.talk_reason === false`, as `_notify_test` sets on a todo whose
//   reason is only the sample `question`) onto `data`, with no composed text in the card's data; itemless cards,
//   unsaved items and the page fallback stay unchanged. Relayed via dedicated types (`mindpage:notificationclick:talk`
//   and `:talk:query`, ignored by older list code); receipt rechecks the flags, writability and saved item in the
//   receiving notebook, remembers the id and acks before branching via `_talk_notify_run` without focus or selection:
//   `_talk_notify_text` composes `[voice] ` plus one fixed sentence per known notification kind (`_talk_notify_lines`),
//   `Tell me about this` when no kind is present, or `Tell me about this: [<kind>]` for an unknown valid kind; in the
//   fallback new-chat form the strict item reference (`name` without `#`, else `id:` and `saved_id`) follows after `: `
//   (or a space after `[<kind>]` for an unknown kind). If the corpus is not current (`_corpus_current(window)` false) or
//   the resume hold runs (`_held()`), falls back to the former new-chat call with `id:` and `saved_id`; otherwise on
//   `_talk_kind(item)` `follow` (todos, vault chats, and saved uniquely named plain items accepted by
//   `window._customize_child`) with the worker's at-most-once guarantee (`window._notification_click_talk_once === true`,
//   or direct single-window `once: true` from `Alt+v`), starts a child chat via `window._voice_talk({ item, text })`
//   whose `text` carries only that fixed sentence (no item text, name, id, label or reply text
//   enters the child chat text, where macros, markup or tags would be live; both `Alt+v` and the
//   notification action `Talk about this` run `_talk_notify_run` and share this rule; stock talker does not
//   advertise `supportsBackgroundText`, so `Alt+v` does nothing with it as before); on `name` when `window._name_item_default`
//   is a function, single-window delivery holds and `window._todoer_talk_naming` is unset, silently
//   names the item with the next free `#<n>` label via `window._name_item_default(item.id)` (without checking
//   task state or directive words), then ends quietly if the account was left, background talk capability is gone or
//   the view became a fixed shared view, falls back with `id:` and `saved_id` if naming returned no `#`-prefixed name,
//   the corpus is no longer current or `_held()` runs, else rereads the item by `saved_id` and starts the child chat
//   if it matches the returned name and is now `follow` (otherwise falls back to the former new-chat call). Every
//   other kind, and any unfulfilled condition above, uses the former new-chat call (`window._voice_talk({ item: null,
//   text })` with the fixed sentence and the item's unique name without its hash sign when current,
//   else `id:` and `saved_id`, each strict). **`Alt+v`** (by code `KeyV`, Alt alone, outside a field, once while held,
//   deduped on `window._todoer_talk_event` across updates, when applied and drafted selections agree) runs the same
//   `_talk_notify_run` path on the selected saved item with no reason and `once: true`, under the receipt conditions
//   (saved item, writable notebook, `supportsText` and `supportsBackgroundText`, not a fixed shared view, account not
//   left) and does nothing where any condition fails. Errors (throws or rejections, including after naming) are logged once via
//   `console.error` without falling back to a second chat. A fresh talk click declines in a fixed shared view (an id already
//   handled can still be acknowledged); ordinary clicks or queries with any non-empty `action` are ignored.
//   `talk`, `done`, `bell`, and `snooze` all check `window._notification_click_quiet_actions` when it is an array
//   (falling back to `window._notification_click_talk === true` for `talk` alone against older workers or
//   pages from before the per-action handshake); `snooze` is the one entry in that list that focuses.

// - Second notification action button: on `reg.showNotification`, for a saved item in a writable notebook,
//   at most one button follows `talk` (or stands alone when `talk` is not offered; two buttons max), only when
//   all three of worker, page handshake, and list advertise that action in `quietActions`, matching the rendered
//   row: items with a visible todo tag are todo rows regardless of reason (`unsnoozed` on an unsnoozed list row
//   with snooze and the reminder `notify` opt-in still set offers `snooze` / `Snooze` carrying `{ count, surfaced }`
//   non-negative safe integers in `data.snooze` — at creation `_snooze_count` normalizes the stored count before
//   the safe-integer check, and `surfaced` is the observed count — routed via `mindpage:notificationclick:snooze`
//   and `:query` at most once to one discovery-selected live window and falling through to an ordinary body click
//   with the same id and no `action` otherwise (best effort: a late answer to the `snooze` query can be taken as
//   the ordinary discovery answer under the same id; `ready` arriving during typed discovery does not itself
//   cause the fallback), never stored as `snooze` by the updated worker (any row a rolled-back worker left with
//   the action is forwarded as it is by the new worker and ignored by updated lists); a delegated `checkin` offers
//   `bell` / `Clear bell` carrying the positive safe integer `surfaced` count in `data.bell`; any other valid
//   `NOTIFY_REASONS` entry, including `reply` and `item`, offers `done` / `Done` where `_LIST_BINS` includes
//   `done`); items without a visible todo tag get `bell` / `Clear bell` on `reply` and `item` carrying a dual
//   32-bit FNV-1a mark in `data.bell` (`/^[ri]:[0-9a-f]{1,8}:[0-9a-f]{1,8}$/`). All four per-action types use
//   `mindpage:notificationclick:<action>` and `:query` and require matching `msg.action`; `done`, `bell`, and
//   `snooze` are posted at most once to a discovery-selected live window and require `_corpus_current(window)` at
//   discovery and receipt (and `done` additionally reads `window._write_confirm_length` normally from `window` and
//   requires own positive finite `whole` and `block` numbers; no fallback constants). Receipt shares the per-window
//   50-id handled set and rechecks row kind and guards: `done` captures the visible snippet before completion, calls
//   `_complete_todo` with `_todo_log_text`, refuses whole-item writes at or above `window._write_confirm_length.whole`,
//   checks today's log item before the logger runs (with a clock reading of its own) and skips daily logging when it
//   is ambiguous, holds an unsaved edit, or its text plus the new line (or the new line alone when absent) reaches
//   `window._write_confirm_length.block`, reporting either outcome with one sticky buttonless clickable notification
//   (`refused` or `unlogged`, never `alert`); `bell` clears only when the live bell matches `data.bell` (delegated
//   todo via `_clear_bell`, non-todo waiting line via `_clear_waiting` with the live key); `snooze` requires a
//   strict `{ count, surfaced }` wire object in `data.snooze`, writable notebook, `_corpus_current(window)`, the
//   reminder `notify` opt-in still set, unsnoozed saved todo on a list with snooze, matching `count` and `surfaced`,
//   and no open snooze dialog in discovery and at receipt (before selecting or acknowledging), then opens
//   `_snooze_dialog` after selection and focus and rechecks account departure plus that same match predicate before
//   applying either a time or Wait. While any snooze picker stays open in this window (opened from a notification,
//   the list action, or a drop on the snooze bin), this window declines ordinary notification clicks for another
//   item in worker discovery (`canHandle: false`), at worker receipt (no selection or ack, whether live or
//   replayed), and before selection in page-owned `_notify_click`; clicks for the same item (matched by `saved_id`,
//   or local `id` when unsaved) are taken as before.

// - Version pairings for the second button: `Snooze`, `Done`, and `Clear bell` are offered only when the confirmed
//   worker lists the action in `quietActions` and the reloaded page forwards it onto `window`; under the talk-only
//   worker or an un-reloaded page from before the per-action handshake none of the three buttons is shown, whereas
//   a window still running the deployed `c66ae64` page (with `5aa7ccd` or the updated list) continues to offer
//   `Done` and `Clear bell` and lacks `Snooze`. Neither the published talk list nor
//   a pre-Talk list (from before 2026-12-10) sees `mindpage:notificationclick:snooze:query`; when only older lists
//   are open, the updated worker falls through to an ordinary body click (selects and focuses, with no dialog). On a
//   rollback to the talk-only worker, an outstanding card's `Done`, `Clear bell`, or `Snooze` action is lost: the old
//   worker may store and send an ordinary click carrying the non-empty `action` and focus or open a window; both the
//   updated list and the published talk list ignore ordinary messages with any non-empty `action` (no dialog, write,
//   selection, or ack; a row a rolled-back worker left stored with the action is also forwarded as it is by the new
//   worker and ignored by updated lists), while a pre-Talk list answers ordinary queries with a non-empty `action` for a selectable
//   item and handles the click as a body click (no dialog). A window still running a list from before every snooze
//   was counted (2026-12-05 release) can re-snooze without changing `snooze_count`, so an older card can match again
//   once that second snooze expires; accepted because reloading each window is part of landing and days-old windows
//   are outside the rollout. `_reply_line` and `_item_preview` default to 120 chars for waiting rows; notification
//   bodies pass 500.

function _extract_template_options(options = {}) {
  const props = ['height', 'style', 'styles', 'classes']
  let {
    height = 'auto',
    style = '',
    styles = '',
    classes = '',
  } = pick(options, props)
  options = omit(options, props) // remove props from options
  if (is_number(height)) height += 'px'
  style = `height:${height};${style}`
  style = `style="${style}"`
  styles = flat(styles).join('\n')
  return { style, styles, classes, ...options }
}

// drag-and-drop widget macro
// | `todoer_widget()` | the main list
// | `todoer_widget({delegated: true})` | the todos the vault agent holds
// | `todoer_widget({snoozed: true})` | the snoozed todos, until their time, each row starting with its time-left mark (`∞` for someday; add `scored: true` for Someday `(ask:0.20,swing:1.20)` questions above dated days, then local day first, then questions and measured decisions (`(ask:0.20,swing:1.20)` at end of line 1, or `(stake:0.49)` / `(stake:0.49,odds:14%)` before `#decision` on line 1, by value of knowing or stake times chance descending — 100% when odds omitted, explicit 0% kept — then swing or plain stake descending, then answered questions (`(hinge:0.69)` at end of line 1 on a todo with no score, decision, or ask — shows `Ans 0.69`, `Ans 0.00` at zero, capped with a trailing ellipsis at `10.1ch` at every width; joins `scored: true` even at zero, stays behind dated days on Someday, ranks by descending stored hundredths before bare `#decision`), then bare `#decision`), then scored outcomes by descending points — an outcome ending in `(pull:0.63,for:lease)` on line 1 (unchanged grammar: optional ASCII sign and up to 2 decimals within the points magnitude after rounding to hundredths, `for:` lowercase ASCII alphanumeric words separated by single hyphens up to 40 chars with the whole word `vs` reserved) shows `0.63 lease` for positives (unsigned and `+` alike), `Δ -0.63` for legacy negatives, or `Δ 0.00` alone for any zero before its points with the same order, capped with a trailing ellipsis (`10.1ch` at every width), where a positive favors the named option, `-` favors its rival, and `Δ` is a difference between choices, never a change since a last run; or `scored: false` for unscored)
// | `height`, `style`, `styles`, `classes` | the widget's size and look
// | `tags`, `storage_key` | only the todos that carry these tags too; the name a list's order is saved under
function todoer_widget(options = {}) {
  // note this macro structure follows that of _plot in #util/plot
  const { style, styles, classes, ...widget_options } =
    _extract_template_options(options)
  // pass along options via item store keyed by macro cid
  // macro cid is also passed to html via template string __cid__
  // macro cid is preferred to html script cid for consistency
  _this.store['todoer-widget-$cid'] = { options: widget_options }
  return block(
    '_html',
    _todoer
      .read('html_widget')
      .replace(/__classes__/g, classes)
      .replace(/__style__/g, style)
      .replace(/\/\* *__styles__ *\*\//g, styles)
      .replace(/#widget\b/g, `#todoer-widget-__cid__`)
      .replace(/__cid__/g, '$cid')
  )
}

// one character of a url in html-escaped text (escapedUrlChar in util.js in mind.page repo):
// an `&` is a url character only in `&amp;` (a real `&` in a query string), while every other
// entity (`&quot;`, `&#34;`, `&lt;`, `&gt;`, `&#39;`) ends the url instead of riding into it
const _url_char = c => `(?:&amp;|(?!&)${c})`

// helper function to linkify urls (regex from util.js in mind.page repo)
// we use _replace_tags to exclude code blocks, html tags, etc
// we apply after link_markdown_links so they are excluded (as html tags)
// the row text is html-escaped, so this is the escaped-html rule (see _url_char above): the
// closing quote of a quoted title arrives as `&quot;` and used to ride into the link whole
function _link_urls(text) {
  return _replace_tags(
    text,
    new RegExp(
      `(^|\\s|\\()([a-z](?:[-a-z0-9\\+\\.])*://${_url_char('[^\\s)<"/]')}+/?` +
        `${_url_char('[^\\s)<:"]')}*${_url_char('[^\\s)<:,."]')})`,
      'g'
    ),
    (m, pfx, url) => `${pfx}<a>${url}</a>`
  )
}

// the tag marks of a row's escaped snippet (the tag regex of util.js in the mind.page repo)
function _mark_tags(text) {
  return text.replace(/(^|\s|\()(#[^#\s<>&\?!,.;:"'`(){}\[\]]+)/g, '$1<mark>$2</mark>')
}

// the markdown links of a row's escaped snippet as anchors. A label ends at its OWN closing
// bracket, so a completed `[marker]` or `[note]` earlier in the row is no part of a later link's
// label. Inside a label, a complete code span and a backslash escape are text whatever they hold
// (a bracket in code, an escaped bracket), and a bracket of the label's own must be one of a
// matched pair, one level deep. A backtick or a backslash is never ordinary text, so a code span
// or an escape cannot be taken apart on a second try (no false link out of a span's inside, and
// one way only to read a label); a backtick with no partner after it is text by its own branch
function _link_markdown_links(text) {
  const piece = /`[^`]*`|`(?![^`]*`)|\\.|[^\[\]`\\]/.source
  const label = new RegExp(`\\[\\s*((?:${piece}|\\[(?:${piece})*\\])*?)\\s*\\]\\(\\s*(.*?)\\s*\\)`, 'g')
  return text.replace(label, (m, text, href) => `<a href="${_.escape(href)}">${text}</a>`)
}

// tests whether an offset in an escaped line lies inside inline code: backticks pair from the
// left, an odd count in `head` opens code from the start, and an unpaired last backtick closes
// at the end only when `tail` holds a backtick or `more` is set (else it opens nothing)
function _inline_code_test(text, cut) {
  const { head = '', tail = '', more = false } = cut ?? {}
  const open = (head.match(/`/g)?.length ?? 0) % 2 == 1
  if (!open && !text.includes('`')) return () => false
  const ticks = open ? [-1] : []
  for (let i = 0; i < text.length; i++) if (text[i] == '`') ticks.push(i)
  if ((more || tail.includes('`')) && ticks.length % 2 == 1) ticks.push(text.length)
  const spans = []
  for (let i = 0; i + 1 < ticks.length; i += 2) spans.push([ticks[i], ticks[i + 1]])
  return offset => spans.some(([start, end]) => offset > start && offset < end)
}

// the wiki links of an escaped row stretch (the app's grammar and builder; the vault's design
// notes/design/wiki_links.md 2.3): a `[[path]]` or `[[path|text]]` reference outside inline code
// becomes the app's anchor under the refs carrier; one that begins inside inline code leaves as
// decimal character references (non-alphanumeric, non-space) so later passes cannot read it, and
// a refused reference stays as written. Shared by todo rows and waiting reply rows
function _link_wiki(text, in_code) {
  const regexp = window._wiki_link_regexp?.()
  const build = window._wiki_link_html
  if (!regexp || !build || !text.includes('[[')) return text
  const test = in_code ?? _inline_code_test(text)
  const refs = s => [...s].map(c => (/[A-Za-z0-9 ]/.test(c) ? c : `&#${c.codePointAt(0)};`)).join('')
  return text.replace(regexp, (m, embed, target, alias, offset) =>
    test(offset)
      ? refs(_.unescape(m))
      : (build(_.unescape(target), alias == null ? null : _.unescape(alias), { refs: true }) ?? m)
  )
}

// wiki links for a waiting reply row's line: links references outside inline code only where the
// row shows the reply's first line as written (`raw`, trimmed, cut at most at its end); inline
// code is paired on that whole trimmed line so clipping past 120 chars cannot expose a code span
function _link_waiting_wiki(line, raw) {
  const escaped = _.escape(line ?? '')
  if (raw == null || !escaped.includes('[[')) return escaped
  const written = String(raw).trim()
  if (!written.startsWith(String(line).replace(/…$/, ''))) return escaped
  return _link_wiki(escaped, _inline_code_test(_.escape(written)))
}

// the row's html: an escaped stretch through the wiki-link, tag, markdown-link and url passes
function _row_html(shown, cut) {
  const escaped = _.escape(shown)
  // (the code spans are worked out only for a row that holds a wiki opener)
  const in_code = escaped.includes('[[') ? _inline_code_test(escaped, cut) : null
  return _link_urls(_link_markdown_links(_mark_tags(_link_wiki(escaped, in_code))))
}

// the anchors of a rendered row (`div`): a wiki link's anchor (data only, the app's builder) gets
// the click stop alone and NO target, so the editor url opens in place, as the marker's review
// anchor does (the vault's design notes/design/wiki_links.md 2.4; a target would leave an empty
// tab behind); an anchor that carries its own inline onclick is authored, and is left exactly as
// written — the app's own passes over item content read the attribute the same way
// (Item.svelte). The task marker's review anchor is #vault's (its href, tooltip and click stop,
// no target), so a click on it takes #vault's path: the browser's in-place navigation hands the
// vscode: url straight to the editor. The rewriting is for the row's PLAIN web links, which do
// want a new tab (and the shortened text)
function _wire_row_links(div) {
  div.querySelectorAll('a').forEach(elem => {
    if (elem.hasAttribute('data-wiki-link')) {
      elem.onclick = e => e.stopPropagation()
      return
    }
    if (elem.getAttribute('onclick')) return
    const text = elem.textContent
    const url = elem.href || text
    elem.title ||= url // default title is url
    // simplify naked url links by trimming out protocol & path/query/fragment
    if (text == url)
      elem.textContent = url
        .replace(/(:\/\/.+?)\/(.+)/, '$1/…')
        .replace(/^.*:\/\//, '')
    // note setting href/target on <a> ausually works better than window.open
    // e.g. avoids an extra tab if launching other apps (e.g. mail) in safari
    elem.href = url
    elem.target = '_blank'
    elem.onclick = e => e.stopPropagation()
  })
}

// internal helper for _render_todoer_widget, assumes Sortable loaded
// normalize a widget's configured tag filter and storage key (shared by __render and _dnd_placed)
function _widget_options(options = {}, strict = true) {
  try {
    if (options != null && typeof options != 'object') {
      if (strict) fatal(`invalid options ${options}`)
      return null
    }
    let { tags = [], snoozed, delegated, storage_key, scored } = options ?? {}
    if (is_string(tags)) tags = tags.split(/[,;\s]+/).filter(t => t)
    if (!Array.isArray(tags) || !tags.every(is_string)) {
      if (strict) fatal(`invalid tags ${tags}`)
      return null
    }
    tags = tags.map(tag => {
      if (tag.match(/^[^#!-]/)) return '#' + tag // tag without hash or negation
      if (tag.match(/^[!-][^#]/)) return tag[0] + '#' + tag // negation without hash
      return tag // valid tag or negation
    })
    tags = uniq(['#todo', ...tags]) // prepend todo tag and remove duplicates
    if (!tags.every(tag => tag.match(/^[!-]?#[^#\s<>&\?!,.;:"'`(){}\[\]]+$/))) {
      if (strict) fatal(`invalid tags ${tags}`)
      return null
    }
    storage_key = storage_key == null ? (delegated ? 'delegated' : tags.join(',')) : String(storage_key)
    if (storage_key == 'version') {
      if (strict) fatal(`storage_key 'version' is reserved (the todoer's build stamp)`)
      return null
    }
    const is_snoozed = !!snoozed
    const is_delegated = !!delegated
    let scored_filter = null
    if (is_snoozed && !is_delegated && scored != null) {
      if (typeof scored != 'boolean') {
        if (strict) fatal(`invalid scored ${scored}`)
        return null
      }
      scored_filter = scored
    }
    return { tags, snoozed: is_snoozed, delegated: is_delegated, storage_key, scored: scored_filter }
  } catch (e) {
    if (strict) throw e
    return null
  }
}

function __render(widget, widget_item) {
  if (!widget) fatal(`invalid/missing widget`)
  if (widget_item.id && typeof _exists == 'function' && !_exists(widget_item.id)) return
  // if ANY widget on the page is dragging, set the flag and return to avoid breaking the drag
  // (2026-09-25; before, only the dragging widget's own render waited): Sortable 1.15 keeps the
  // drag's state (the dragged row, its ghost and clone, the root list) in variables shared by
  // every instance, and destroying an instance, this render's first step for the old list and
  // bins, ends the drag WITHOUT its events and nulls that state: the release then finds no
  // drag to end, the ghost row stays, unchoose never fires and the dragging widget keeps its
  // class for good. the deferred renders run at the drag's end (onUnchoose), each with the
  // item it was asked for
  // a press pending on a widget's row defers the render the same way (2026-10-28): Sortable
  // 1.15's static `dragged` names the row of a press from the pointer's down to its release (a
  // touch awaiting its delay, a chosen row awaiting the move that starts the drag), and
  // destroying an instance releases that press without events (destroy calls _onDrop with no
  // event), so the drag it was about to start finds nothing: the tasks lane's snooze drag lost
  // its grabbed row this way to the pinned item's re-render landing between the grab and the
  // drag's first move. a press ends in a release that dispatches unchoose whether a drag
  // started or not (a tap, and a touch scroll that began on a row, included), which runs the
  // renders deferred; the sideways grab releases a press without events itself and presses
  // again, so it runs them when the second press fails (_grab_on_sideways_touch)
  if (
    widget.classList.contains('dragging') ||
    document.querySelector('.todoer-widget.dragging') ||
    Sortable.dragged?.closest('.todoer-widget')
  ) {
    debug('delaying render due to dragging or pending press')
    widget._renderPendingDragging = widget_item
    widget._renderOwed = true
    return
  }
  // parse widget options before removing the previous list and bins so faulty options throw
  // without leaving half-built columns lacking `sortable`
  const options = widget_item.store[widget.id]?.options ?? {}
  const { tags, snoozed, delegated, storage_key, scored } = _widget_options(options)
  const is_main = !snoozed && !delegated
  const render_now = Date.now()
  delete widget._renderOwed
  // THE READER'S PLACE (2026-12-19): the rebuild below can change the list's height, and WebKit
  // does not anchor scroll in a scrolling body (the app's default scroller), so what is read BELOW
  // the widget jumps by that change. this correction and hold run ONLY when the active scroller is
  // document.body (old apps without window._scroller included); on any other scroller the list
  // rebuilds plainly so native scroll anchoring is observed directly. for an existing list (drawn
  // here before, and not already held) in a shown single column, its bottom edge is measured here
  // and again once the rows are rebuilt (see there); a hidden host (a folded item keeps its list
  // mounted far off-screen), a multi-column layout and a first draw into an empty element are left
  // alone: their bottoms say nothing of the reader
  const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
  const on_body = scroller === document.body
  const prev_storage_key = widget._storage_key
  const shown_single_col =
    on_body &&
    !widget._heightHeld &&
    prev_storage_key !== undefined &&
    !!widget.closest?.('.column:not(.hidden):not(.multi-column)') &&
    !widget.closest('.super-container.hidden')
  const widget_rect_before = shown_single_col ? widget.getBoundingClientRect?.() : undefined
  const bottom_before = widget_rect_before?.bottom
  // on the owner's phone the page still seemed to shift under a moving finger (2026-12-19:
  // "it seems to work if i'm not scrolling, if i'm scrolling it seems to still shift under my
  // finger"). while scrolling is detected on Body, a list wholly above the reader holds its prior
  // outer height before teardown (so mid-render layout reads cannot temporarily shrink and clamp
  // the scroll) and requests the correction once scrolling rests (see _hold_height)
  const scrolling = on_body && typeof _reader_scrolling == 'function' && _reader_scrolling() // (starts the watch)
  if (scrolling && bottom_before <= 0) _hold_height(widget, getComputedStyle(widget).height)
  // PARTIAL-LIST ROW ANCHOR (2026-12-29): on Body alone, for a previously drawn unheld main list
  // whose own .list box crosses the visible top while the page and reader are at rest, capture
  // the topmost intersecting row (including a clipped row) in layout-viewport CSS px and apply one
  // synchronous residual adjustment after final sorting, clamped to [_page_top(), maxScroll]
  const read_viewport = () => {
    if (typeof window == 'undefined') return null
    const vv = window.visualViewport
    if (!vv) return null
    const inner_h = window.innerHeight
    const doc_w = document.documentElement?.clientWidth
    const { offsetTop, offsetLeft, height, width, scale } = vv
    if (
      !Number.isFinite(offsetTop) ||
      !Number.isFinite(offsetLeft) ||
      !Number.isFinite(height) ||
      !Number.isFinite(width) ||
      !Number.isFinite(scale) ||
      !Number.isFinite(doc_w) ||
      !Number.isFinite(inner_h)
    ) return null
    if (!(height > 0) || !(width > 0) || !(doc_w > 0) || !(inner_h > 0) || Math.abs(scale - 1) > 0.01) return null
    if (Math.abs(offsetTop) >= 1 || Math.abs(offsetLeft) >= 1) return null
    if (Math.abs(doc_w - width) >= 1 || Math.abs(inner_h - height) > 24) return null
    return { top: offsetTop, bottom: offsetTop + height, left: offsetLeft, width, height, scale }
  }
  const read_scroll_bounds = () => {
    if (typeof window == 'undefined' || typeof window._page_top != 'function') return null
    const min = window._page_top()
    const sh = document.body?.scrollHeight
    const ch = document.body?.clientHeight
    const cur = document.body?.scrollTop
    if (!Number.isFinite(min) || min < 0 || !Number.isFinite(sh) || !Number.isFinite(ch) || !(ch > 0) || !Number.isFinite(cur)) return null
    const max = sh - ch
    if (!(max >= min) || cur < min || cur > max) return null
    return { min, max, cur }
  }
  const can_row_anchor = now => {
    if (!shown_single_col || !is_main || prev_storage_key !== storage_key || !(bottom_before > 0) || !(widget_rect_before?.top < 1)) return false
    if (widget._heightHeld || !widget.closest?.('.column:not(.hidden):not(.multi-column)') || widget.closest('.super-container.hidden')) return false
    if (typeof window == 'undefined' || typeof window._body_row_anchor_ready != 'function') return false
    if (((window._scroller?.() ?? document.body) !== document.body) || (window._scroller_mode != null && window._scroller_mode !== 'body')) return false
    if (document.visibilityState !== 'visible') return false
    const live_scrolling = scrolling || (typeof _reader_scrolling == 'function' && _reader_scrolling())
    if (live_scrolling || widget._orderAfterDrag || widget._dndRefused) return false
    if (window._todoer_windows?.hold || window._todoer_scroll_hold) return false
    if (window._todoer_touch_watch?.disarmed) return false
    if (now - (window._todoer_last_release ?? 0) < 500) return false
    if (window._modal_visible?.()) return false
    if (window._popstate_scroll_pending || window._editor_change_pending) return false
    if (window._last_reader_scroll_time > 0 && now - window._last_reader_scroll_time < 500) return false
    const active_el = document.activeElement
    if (
      active_el &&
      (active_el.isContentEditable ||
        ['TEXTAREA', 'INPUT', 'SELECT', 'IFRAME'].includes(active_el.tagName) ||
        active_el.closest?.('.editor'))
    ) return false
    let ready = false
    try { ready = window._body_row_anchor_ready() === true } catch { return false }
    return ready
  }
  let row_anchor = null
  if (can_row_anchor(render_now)) {
    const vp_before = read_viewport()
    const bounds_before = vp_before ? read_scroll_bounds() : null
    const prev_list = bounds_before
      ? Array.from(widget.children ?? []).find(c => c.classList?.contains?.('list'))
      : null
    if (prev_list && !prev_list._todoer_touch_press) {
      const list_rect = prev_list.getBoundingClientRect?.()
      if (
        list_rect &&
        Number.isFinite(list_rect.top) &&
        Number.isFinite(list_rect.bottom) &&
        list_rect.height > 0 &&
        list_rect.width > 0 &&
        list_rect.top < vp_before.top &&
        list_rect.bottom > vp_before.top
      ) {
        const prev_rows = Array.from(prev_list.children ?? [])
        const n = prev_rows.length
        const valid_box = r =>
          !!r && Number.isFinite(r.top) && Number.isFinite(r.bottom) && r.height > 0 && r.width > 0
        let anchor_idx = -1
        let anchor_rect = null
        if (
          n > 0 &&
          typeof document.elementFromPoint == 'function' &&
          Number.isFinite(list_rect.left) &&
          vp_before.width > 0
        ) {
          const hit_x = Math.max(
            vp_before.left + 1,
            Math.min(vp_before.left + vp_before.width - 2, list_rect.left + list_rect.width / 2)
          )
          const hit_y = vp_before.top + Math.min(1, vp_before.height / 2)
          const hit_row = document.elementFromPoint(hit_x, hit_y)?.closest?.('.list-item-container')
          if (hit_row && hit_row.parentElement === prev_list) {
            let k = prev_rows.indexOf(hit_row)
            if (k >= 0) {
              let r = prev_rows[k].getBoundingClientRect?.()
              if (valid_box(r) && r.bottom > vp_before.top && r.top < vp_before.bottom) {
                let steps = 0
                while (k > 0 && steps < 4) {
                  const pr = prev_rows[k - 1].getBoundingClientRect?.()
                  if (!valid_box(pr)) { k = -1; break }
                  if (pr.bottom <= vp_before.top) break
                  k--
                  r = pr
                  steps++
                }
                if (k === 0 || (k > 0 && steps < 4)) {
                  anchor_idx = k
                  anchor_rect = r
                }
              }
            }
          }
        }
        if (anchor_idx < 0 && n > 0) {
          let lo = 0, hi = n - 1, bad = false, best_idx = -1, best_rect = null
          while (lo <= hi) {
            const mid = (lo + hi) >> 1
            const r = prev_rows[mid].getBoundingClientRect?.()
            if (!valid_box(r)) { bad = true; break }
            if (r.bottom <= vp_before.top) lo = mid + 1
            else { best_idx = mid; best_rect = r; hi = mid - 1 }
          }
          if (!bad && best_idx >= 0 && best_rect.top < vp_before.bottom) {
            anchor_idx = best_idx
            anchor_rect = best_rect
          }
        }
        if (anchor_idx >= 0 && anchor_rect) {
          const anchor_id = prev_rows[anchor_idx].getAttribute?.('data-id')
          if (anchor_id) {
            let anchor_count = 0
            const prev_side = new Map()
            for (let i = 0; i < n; i++) {
              const id = prev_rows[i].getAttribute?.('data-id')
              if (!id) continue
              if (id === anchor_id) anchor_count++
              else prev_side.set(id, (prev_side.get(id) ?? 0) | (i < anchor_idx ? 1 : 2))
            }
            if (anchor_count === 1) {
              row_anchor = {
                id: anchor_id,
                top: anchor_rect.top,
                vp_top: vp_before.top,
                vp_left: vp_before.left,
                vp_width: vp_before.width,
                vp_height: vp_before.height,
                vp_scale: vp_before.scale,
                prev_side,
              }
            }
          }
        }
      }
    }
  }
  widget.querySelectorAll(':is(.list,.bin)')?.forEach(col => {
    col.sortable.destroy() // important, prevents flickering, see note below
    col.remove()
  })
  widget._dnd_row?.sortable?.destroy()
  widget._dnd_row?.remove()
  delete widget._dnd_row

  const list = document.createElement('div')
  list.className = 'list'

  widget._snoozed = snoozed // read by a bin button's press (its snooze button brings a snoozed todo back)
  widget._delegated = delegated // read by a bin button's press (re-delegating from the delegated list leaves the row in it)
  if (typeof _watch_list_visibility == 'function') _watch_list_visibility(widget)

  // the bins: the AGENT bin (a delegation) comes FIRST on every widget, followed by
  // done/snooze/cancel on the main and snoozed lists; the delegated list (design 2.2) has the
  // agent bin (a re-delegation) and the OWNER bin (a take-back) only (_LIST_BINS, shared with
  // _todo_buttons so a widget and a no-row todo cannot drift apart).
  // NOTE: the widget is a flex row (the list, then the bins) while a row is dragged, so the append
  // order below is the row order; the bins' rounded outer edges and drag margins in todoer-widget.html follow it
  const bins = {}
  for (const name of _LIST_BINS[delegated ? 'delegated' : snoozed ? 'snoozed' : 'main']) {
    const elem = document.createElement('div')
    elem.className = `${name} bin`
    elem.setAttribute('_clickable', '')
    bins[name] = elem
  }
  const { agent: agent_bin = null, done: done_bin = null, snooze: snooze_bin = null, cancel: cancel_bin = null, owner: owner_bin = null } = bins

  // console.debug(`rendering list ${storage_key} in ${widget.id} ...`)

  // initialize per-widget membership and order state (delegated and snoozed do not save an order)
  widget._storage_key = is_main ? storage_key : null
  widget_item.store._todoer ??= { items: {}, order: {}, was: {}, held: {}, held_timer: {} }
  widget_item.store._todoer.items ??= {}
  widget_item.store._todoer.order ??= {}
  widget_item.store._todoer.was ??= {}
  widget_item.store._todoer.held ??= {}
  widget_item.store._todoer.held_timer ??= {}
  const prev_members = widget_item.store._todoer.items[widget.id]
  const prev_timer = widget_item.store._todoer.held_timer[widget.id]
  const members = (widget_item.store._todoer.items[widget.id] = new Set())
  const delegated_keys = delegated ? new Map() : null
  const scored_rows = scored === true ? [] : null
  if (delegated) {
    widget._meta = members
    widget._rerender = () => __render(widget, widget_item)
    widget._destroy = () => { delete widget._delegated; delete widget._rerender; if (typeof _sync_item_meta == 'function') _sync_item_meta() }
    widget.setAttribute?.('_destroy', '')
  } else {
    delete widget._meta
    delete widget._rerender
  }
  const held_ids = (widget_item.store._todoer.held[widget.id] = new Set())
  const replies_omitted = is_main && tags.length == 1 && !_todoer.store?.reply_seen
  const dnd_val = _todoer.store?.dnd_suppress ? null : _dnd_sync()
  const dnd_on = !!(_todoer.store?.dnd_suppress || dnd_val?.on)
  const dnd_at = dnd_val?.on ? dnd_val.at : null
  const prev_held_timer = dnd_at != null && prev_timer?.at === dnd_at ? prev_timer.ids : null
  const held_timer = (widget_item.store._todoer.held_timer[widget.id] = { at: dnd_at, ids: new Set() }).ids
  const dnd_placed = is_main && dnd_on ? _dnd_placed(widget_item, storage_key, prev_members) : null

  // the selected item of this window (its own target where it has one, else the item the linked
  // other window shows): its row is marked selected (and other where the other window shows it)
  const selected = _selected_item(undefined, { mounted: false })?.id
  const selected_other = !!selected && _window_target()?.id != selected
  // insert all todo items into list
  let have_unsnoozed = false
  let review_anchor // the #vault item's review-anchor builder, resolved at the first task row that needs it
  for (const item of _items()) {
    if (typeof _arrival_held == 'function' && _arrival_held(item)) continue
    // a todo by its VISIBLE tags: the status tag is the item's own #todo, never a hidden
    // dependency on it (#_todo, which item.tags lists as #todo too). a completed todo that
    // keeps one must not come back as a row (review 2 of 2026-11-17: it did at the next
    // render, its snippet taken from a lower-case #todo that the completion rightly left, a
    // selector in a stylesheet written in capitals). the widget's other tags are matched
    // over all of the item's tags, hidden ones included, as before
    if (!item.tags_visible.includes('#todo')) {
      // an item that waits on the owner without being a todo (_waits) has a row of its own in the
      // main list of a widget with no tags of its own: a bell mark that names what it waits for,
      // the item's name, the reply's first line. A drop on the done bin clears it (onEnd); the
      // item's text is never written for it. Its place in the list is saved as a todo's is
      const waits = is_main && tags.length == 1 ? _waits(item) : null
      if (!waits) continue
      if (dnd_placed && !prev_members?.has(item.id) && !_dnd_has(dnd_placed, item)) {
        held_ids.add(item.id)
        continue
      }
      members.add(item.id)
      const container = document.createElement('div')
      container.className = 'list-item-container'
      container.setAttribute('data-id', item.id) // used for saving below
      container.setAttribute('data-waits', waits)
      if (item.id == selected) {
        container.classList.add('selected')
        if (selected_other) container.classList.add('other')
      }
      const div = document.createElement('div')
      div.className = 'list-item'
      div.setAttribute?.('data-haptic', 'tap')
      const [name, line, raw] = _waiting_parts(item, waits)
      // what this row shows (the reply or the write stamp), kept on the row: a clear made from it
      // (the bell, a bin) is of THIS one, also when a newer one has arrived while held or dragged
      const key = _wait_key_of(item, waits)
      container.setAttribute('data-wait-key', key)
      container.title = `${waits}: waits on you; click the bell or drop it on done to clear it\n${[name, line].join(' ').trim()}`
      // the name as a tag, then the escaped line (with wiki links alone on a reply row showing the
      // reply's first line as written, cut at most at its end; an item row stays text)
      div.innerHTML =
        `<mark class="waits">${waits}</mark> ` +
        (name ? _mark_tags(_.escape(name)) + ' ' : '') +
        _link_waiting_wiki(line, raw)
      // the bell's own click clears the row (as its drop on the done bin does), not the row's
      const bell = div.querySelector?.('mark.waits')
      if (bell) {
        bell.setAttribute?.('data-haptic', 'tap')
        bell.onclick = e => {
          e.stopPropagation()
          e.preventDefault()
          if (_clear_waiting(item, key)) _rerender_todoer_widgets()
        }
      }
      _wire_row_links(div)
      div.onclick = e => {
        e.stopPropagation() // do not propagate click to item
        e.preventDefault()
        // ignore clicks too close to an item being let go (as a todo's row does)
        if (Date.now() - last_unchoose_time < 250 && Date.now() - last_choose_time > 500) return
        // an item deleted while its row was pressed (the row stays until the pointer is up): its
        // fields throw, and there is nothing to select
        if (!_item(item.id, { silent: true })) return
        _select_item(item, null, false, !!item.saved_id && typeof _is_shift_click == 'function' && _is_shift_click(e), false, true)
      }
      container.appendChild(div)
      list.appendChild(container)
      continue
    }
    if (
      !tags.every(tag => {
        if (tag[0] == '#') return item.tags.includes(tag)
        else return !item.tags.includes(tag.substr(1)) // negation via ^[!-]
      })
    )
      continue // filtered out based on tags
    if (item.tags.includes('#menu')) continue // skip menu items
    // the list a task belongs to (design 2.2): the bridge's projection, overlaid by this tab's
    // pending command until the bridge acknowledges it; an agent-held (or pending-delegate)
    // task sits in the delegated list only, whatever its snooze state
    const state = _task_state(item)
    let pending = _pending_commands()[item.id]
    if (pending && state?.acked?.[pending.id]) {
      delete _pending_commands()[item.id] // acknowledged: the projection decides from here
      pending = null
    }
    // a bound child's list reads its parent's projection too (the standing /land, design 2.9)
    const parent_item = state?.parent ? _item(state.parent, { silent: true }) : null
    const parent_state = parent_item ? _task_state(parent_item) : null
    const task_list = _task_list(state, pending, parent_state)
    if (delegated) {
      if (task_list != 'delegated') continue
    } else {
      if (task_list == 'delegated') continue
      // skip based on snoozed state (via metadata in item's own global store)
      const todoer = item._global_store._todoer
      if (!!snoozed != !!todoer?.snoozed) continue
      // (the saved order cannot tell that a todo is BACK from a snooze: it keeps the id of a todo whose
      // leaving no tab saw at its last save. the record that an unsnooze writes, a zero snooze beside
      // its time, stands until a list that shows the todo saves its order. the bridge's own stamp, a
      // time with no snooze beside it, is no such record: it also marks a row that never left the list)
      const back = todoer?.snoozed === 0 && typeof todoer.unsnoozed == 'number'
      const wake = todoer?.wake
      const timer_wake = !!wake && typeof wake == 'object' && wake.by == 'timer' && typeof todoer.unsnoozed == 'number' && wake.at === todoer.unsnoozed
      const cleared_timer = todoer?.snoozed === 0 && !Object.hasOwn(todoer, 'unsnoozed') && !Object.hasOwn(todoer, 'wake')
      const kept_timer = !!prev_held_timer?.has(item.id) && (timer_wake || cleared_timer)
      if (
        is_main &&
        dnd_on &&
        (((_dnd_waited(todoer) || kept_timer) && pending?.kind != 'takeback') ||
          (dnd_placed && !prev_members?.has(item.id) && (back || !_dnd_has(dnd_placed, item)) && _dnd_attention(item, state, task_list, pending)))
      ) {
        _notify_change(item, { state, list: task_list, dnd: true })
        if (_extract_todo_snippet(item)) {
          held_ids.add(item.id)
          if (kept_timer || timer_wake) held_timer.add(item.id)
        }
        continue
      }
    }
    // read grammar view once for score parsing, optional snoozed scored-filter, and row snippet
    const raw = typeof item.read == 'function' ? item.read() : item.text
    const score = typeof _parse_score == 'function' ? _parse_score(raw) : null
    const decision = typeof _parse_decision == 'function' ? _parse_decision(item, raw, score) : null
    const ask = typeof _parse_ask == 'function' ? _parse_ask(item, raw, score, decision) : null
    const hinge = typeof _parse_hinge == 'function' ? _parse_hinge(raw, score, decision, ask) : null
    if (snoozed && !delegated && scored !== null && (decision != null || score != null || ask != null || hinge != null) !== scored) continue
    // record if we have unsnoozed items to trigger a sort & save below
    if (item._global_store._todoer?.unsnoozed) have_unsnoozed = true

    // extract the original snippet once (finding the todo tag and choosing its original side);
    // reuse `orig_text` for logging, marker checks, question detection, and click selection, and
    // omit the parsed line-1 score span only in `text` for row display
    const orig_cut = {}
    const pos = {}
    const orig_text = _extract_todo_snippet(item, orig_cut, raw, pos)
    if (!orig_text) continue // no todo tag found (should have logged error)
    const pull = score && !decision && typeof _parse_pull == 'function' ? _parse_pull(raw, score, decision) : null
    const cut = {} // what the display snippet's truncation left out, read by the tooltip (_row_title)
    const text =
      typeof _display_snippet == 'function'
        ? _display_snippet(raw, score, orig_text, orig_cut, pos, cut, decision, ask, pull, hinge)
        : (Object.assign(cut, orig_cut), orig_text)
    // a chat that became a todo: decided on the original snippet so score removal never changes
    // question detection or completion log text (see _row_question)
    const question = _row_question(item, orig_text, raw)
    // a project's bound child (its projection carries `parent`): the row is marked ↳ and its
    // tooltip names the parent (vault project design 2.7); presentation only
    const parent = state?.parent ? _parent_of(state.parent) : null

    members.add(item.id)
    const div = document.createElement('div')
    div.className = 'list-item'
    div.setAttribute?.('data-haptic', 'tap')
    const container = document.createElement('div')
    container.className = 'list-item-container'
    if (pending) container.setAttribute('data-pending', pending.kind) // the overlay, until acked
    if (item.id == selected) {
      container.classList.add('selected')
      if (selected_other) container.classList.add('other')
    }
    list.appendChild(container)
    container.appendChild(div)
    container.setAttribute('data-id', item.id) // used for saving below
    if (!item.saved_id) {
      div.style.opacity = 0.5 // indicate unsaved state
      dispatch_task(
        `detect_save.${item.id}`,
        () => {
          if (!_exists(item.id)) return null // item deleted
          if (!item.saved_id) return // still unsaved, try again later
          div.style.opacity = 1 // indicate saved state
          return null // finish repeating task
        },
        250,
        250
      ) // try every 250ms until saved
    }

    // the row shows the snippet's visible text (_visible) on one line, its tooltip the same in
    // its lines (_row_title), under the tooltip's own first lines: a snoozed todo's time, a
    // child's parent. the done bin logs the row's text under those lines, as it always has
    const snooze_store = snoozed ? item._global_store?._todoer : null
    const snoozed_until = snooze_store?.snoozed
    const snoozed_someday = snoozed && _is_someday(snoozed_until)
    const snoozed_date = snoozed && !snoozed_someday ? new Date(snoozed_until) : null
    const snoozed_at = snoozed ? (snoozed_someday ? 'someday' : snoozed_date.toLocaleString()) : ''
    const first_lines =
      (snoozed ? snoozed_at + '\n' : '') +
      (parent ? `child of ${parent}\n` : '')
    const orig_shown = _visible(orig_text).replace(/\s+/g, ' ')
    const snippet_shown = _visible(text).replace(/\s+/g, ' ')
    const asked = question ? _visible(question.raw) + (question.more ? ' …' : '') : ''
    const asked_shown = asked.replace(/\s+/g, ' ').trimStart()
    container.title = first_lines + _row_title(text, cut) + (asked ? '\n' + asked : '')
    const shown = asked_shown ? snippet_shown.trimEnd() + ' ' + asked_shown : snippet_shown
    const log_shown = asked_shown ? orig_shown.trimEnd() + ' ' + asked_shown : orig_shown
    container._log_text = (first_lines + log_shown).replace(/\s+/g, ' ')
    // a projection change this tab has not notified yet (the hook notifies first; a render
    // catches a delivery the hook did not see, see _notify_change)
    _notify_change(item, { state, list: task_list, parent, dnd: dnd_on })

    // the row's html: the escaped snippet (and a chat-todo's question, paired separately against
    // its own clip) through the wiki-link, tag, markdown-link and url passes (_row_html), then a
    // task's marker linked to its worktree's review (design 2.4: presentation only, the text keeps
    // its one bracketed word; the vault item's builder, resolved once per render) and a NAMED
    // item's label first (_row_label)
    let html = asked_shown
      ? _row_html(snippet_shown.trimEnd(), cut) + ' ' + _row_html(asked_shown, { more: question.more })
      : _row_html(snippet_shown, cut)
    if (state?.worktree && review_anchor === undefined) review_anchor = _review_anchor_builder()
    html = _decorate_row(html, orig_text, state, review_anchor, parent, _row_label(item, shown))

    // determine suffix vs prefix snippet based on #todo suffix match
    // (a row that ends in its question reads from the left, as a suffix snippet does)
    if (question || !text.match(/(?:^|\s|\()#todo$/)) {
      if (!question && !text.startsWith('#todo')) fatal('missing #todo prefix') // sanity check
      // on a delegated row with content before the todo tag (a name, a state marker, a child's
      // arrow), put that lead in a shrinkable box (.ltr-lead) and start .ltr-text at the tag so a
      // long lead cannot push the tag and title past the row's right edge; a row starting at the
      // tag stays inline
      const at = delegated ? html.search(/<mark>#todo<\/mark>/i) : -1
      if (at > 0) {
        div.classList.add('ltr')
        const lead = document.createElement('span')
        lead.className = 'ltr-lead'
        lead.innerHTML = html.slice(0, at)
        div.appendChild(lead)
        const span = document.createElement('span')
        span.className = 'ltr-text'
        span.innerHTML = html.slice(at)
        div.appendChild(span)
      } else {
        div.innerHTML = html
      }
    } else {
      // use direction=rtl on an inner span to truncate (and add ellipsis) on the left while
      // keeping marks prepended to .list-item (age, time-left, bell) visible at the left edge
      div.classList.add('rtl')
      const span = document.createElement('span')
      span.className = 'rtl-text'
      span.style.direction = 'rtl'
      span.style.textAlign = 'left'
      // set title on container to avoid &lrm in title text

      // clip on Safari since text-overflow:ellipsis truncates wrong end for rtl
      // it only ~works if original whitespace is maintained (by dropping lines)
      // see webkit bug at https://bugs.webkit.org/show_bug.cgi?id=164999
      if (/^((?!chrome|android).)*safari/i.test(navigator.userAgent))
        span.style.textOverflow = 'clip'

      // use &lrm; to avoid non-alphanumeric prefixes being treated as ltr
      // see https://stackoverflow.com/a/27961022
      span.innerHTML = '&lrm;' + html
      div.appendChild(span)
    }

    // the bell of a todo that came up since the owner last cleared it (_bell): its kind, and a
    // click of its own that clears it (the row stays)
    const rings = _bell(item, state, delegated ? 'delegated' : 'main')
    if (rings) {
      const bell = document.createElement('mark')
      bell.className = 'waits'
      bell.setAttribute?.('data-haptic', 'tap')
      bell.innerText = rings
      bell.title = `${rings}: came up for you; click the bell to clear it`
      const came_up = state.surfaced // the count this bell shows: its click clears that one
      bell._came_up = came_up
      bell.onclick = e => {
        e.stopPropagation()
        e.preventDefault()
        if (_clear_bell(item, came_up)) _rerender_todoer_widgets()
      }
      div.prepend(bell, ' ')
    }

    if (ask) {
      const swing = document.createElement('mark')
      swing.className = 'score swing'
      swing.textContent = ask.swing_text
      swing.title = `Swing ${ask.swing_text} points`
      swing.setAttribute('role', 'img')
      swing.setAttribute('aria-label', swing.title)
      div.prepend(swing, ' ')
      const pill = document.createElement('mark')
      pill.className = 'score ask'
      pill.textContent = `? ${ask.text}`
      pill.title = `Question, value of knowing ${ask.text} points`
      pill.setAttribute('role', 'img')
      pill.setAttribute('aria-label', pill.title)
      div.prepend(pill, ' ')
    } else if (hinge) {
      const pill = document.createElement('mark')
      pill.className = 'score hinge'
      pill.textContent = `Ans ${hinge.text}`
      pill.title = `Answered. Changing one answer moved the decision gap by up to ${hinge.text} points in the scenarios tested, rounded.`
      pill.setAttribute('role', 'img')
      pill.setAttribute('aria-label', pill.title)
      div.prepend(pill, ' ')
    } else if (decision || score) {
      if (decision?.stake?.odds != null) {
        const odds = document.createElement('mark')
        odds.className = 'score'
        odds.textContent = `${decision.stake.odds}%`
        odds.title = `${decision.stake.odds} percent chance of coming up`
        odds.setAttribute('role', 'img')
        odds.setAttribute('aria-label', odds.title)
        div.prepend(odds, ' ')
      }
      const pill = document.createElement('mark')
      pill.className = decision ? 'score decision' : score.value > 0 ? 'score pos' : score.value < 0 ? 'score neg' : 'score'
      // a bare decision's pill carries no text (the widget's style draws its fork glyph); a
      // measured decision shows its formatted stake beside the fork with a full accessible name
      pill.textContent = decision ? (decision.stake ? ' ' + decision.stake.text : '') : score.text
      pill.title = decision
        ? decision.stake
          ? `Decision stake ${decision.stake.text} points`
          : 'decision'
        : pull
          ? score.value > 0
            ? `Score plus ${score.value} points`
            : score.value < 0
              ? `Score minus ${-score.value} points`
              : 'Score 0 points'
          : `score: ${score.text}`
      if (decision || pull) {
        pill.setAttribute('role', 'img')
        pill.setAttribute('aria-label', pill.title)
      }
      div.prepend(pill, ' ')
      if (pull) {
        const mark = document.createElement('mark')
        mark.className = 'score pull'
        const spoken = pull.for_name.replace(/-/g, ' ')
        mark.textContent = pull.value > 0 ? `${pull.text} ${spoken}` : pull.value < 0 ? `Δ -${pull.text}` : `Δ ${pull.text}`
        mark.title =
          pull.value > 0
            ? `Pull ${pull.text} points toward ${spoken}`
            : pull.value < 0
              ? `Pull minus ${pull.text} points away from ${spoken}`
              : `Pull ${pull.text} points, neutral at displayed precision`
        mark.setAttribute('role', 'img')
        mark.setAttribute('aria-label', mark.title)
        div.prepend(mark, ' ')
      }
    }

    if (delegated) {
      const updated = state?.updated
      const bare_age = _age(updated, render_now)
      const wake_at = state?.wake
      const valid_wake = typeof wake_at == 'number' && Number.isFinite(wake_at) && wake_at > 0 && !_is_someday(wake_at) ? wake_at : null
      const wake_suffix = _wake_suffix(wake_at, render_now)
      const prefix = bare_age + _stats_suffix(state?.stats)
      const details = _age_title(updated, state?.stats, wake_at)
      const age = document.createElement('mark')
      // bare age in the row (with clock + countdown span inside .wake when a wake is armed, and
      // `busy` beside it while an agent is at work on the item: _busy); full status line first in the tooltip
      const until = valid_wake != null ? _work_until(item, render_now, state) : 0
      const busy = _busy(item, render_now, state, until)
      age.className = wake_suffix ? (busy ? 'age wake busy' : 'age wake') : 'age'
      age.innerText = bare_age
      age._busy = busy
      age._rings = !!rings
      age.title = prefix + wake_suffix + '\n' + details
      if (wake_suffix) {
        const left = document.createElement('span')
        left.className = 'wake-left'
        left.textContent = busy ? '' : ' ' + _wake_left(wake_at, render_now)
        age.appendChild(left)
        age._wake_left_el = left
        age._wake_at = wake_at
        age._wake_title = now => prefix + _wake_suffix(wake_at, now) + '\n' + details
      }
      if (until) age._work_until = until
      div.prepend(age, ' ')
      const local_fresh = pending?.kind == 'delegate'
      const raw_fresh = local_fresh ? pending.at : state?.held == 'agent' ? state.fresh_at : null
      const fresh_at = typeof raw_fresh == 'number' && Number.isFinite(raw_fresh) && raw_fresh > 0 ? raw_fresh : null
      const fresh = local_fresh || fresh_at != null
      const turn_open = state?.held == 'agent' && state.turn_open === true
      delegated_keys.set(container, {
        group: fresh ? -1 : rings ? 0 : busy || turn_open ? 1 : 2,
        fresh_at,
        surfaced_at: typeof state?.surfaced_at == 'number' && Number.isFinite(state.surfaced_at) && state.surfaced_at > 0 ? state.surfaced_at : null,
        wake: valid_wake,
        updated: typeof updated == 'number' && Number.isFinite(updated) && updated > 0 ? updated : null,
        id: String(item.saved_id ?? item.id),
      })
    } else if (snoozed) {
      if (scored_rows) {
        const valid_date =
          !snoozed_someday &&
          typeof snoozed_until == 'number' &&
          Number.isFinite(snoozed_until) &&
          snoozed_until > 0 &&
          Number.isFinite(snoozed_date.getTime())
        scored_rows.push({
          elem: container,
          day: valid_date
            ? snoozed_date.getFullYear() * 10000 + (snoozed_date.getMonth() + 1) * 100 + snoozed_date.getDate()
            : snoozed_someday
              ? ask
                ? -Infinity
                : SNOOZE_SOMEDAY
              : Infinity,
          rank: ask ? 0 : hinge ? 1 : decision ? (decision.stake ? 0 : 2) : 3,
          value: ask ? ask.value * 100 : hinge ? hinge.value : decision ? (decision.stake ? decision.stake.value * (decision.stake.odds ?? 100) : 0) : score.value,
          plain: ask ? ask.swing : decision?.stake ? decision.stake.value : 0,
          until: valid_date ? snoozed_until : 0,
          id: String(item.saved_id ?? item.id),
        })
      }
      const mark = _snooze_mark(snooze_store, render_now)
      if (mark) {
        const age = document.createElement('mark')
        age.className = 'age'
        age.title = mark.title
        if (mark.label) {
          const glyph = document.createElement('span')
          glyph.className = 'someday-glyph'
          glyph.textContent = SNOOZE_SOMEDAY_GLYPH
          age.innerText = mark.text.slice(SNOOZE_SOMEDAY_GLYPH.length)
          age.prepend(glyph)
          age.setAttribute('role', 'img')
          age.setAttribute('aria-label', mark.label)
        } else {
          age.innerText = mark.text
        }
        div.prepend(age, ' ')
      }
    }

    // handle clicks and modify styling for row tags (age, score, and bell marks are not tags;
    // a named item's leading own-name mark keeps its title and tap cue and skips its own click
    // handler so taps bubble to the row's click)
    const label = item.label
    div.querySelectorAll('mark:not(.age):not(.waits):not(.score)').forEach((elem, i) => {
      let tag = elem.textContent.replace(/#_/, '#')
      if (label) tag = _resolve_tag(label, tag) ?? tag
      elem.title = tag
      elem.setAttribute?.('data-haptic', 'tap')
      if (i === 0 && label && item.name === label && tag.toLowerCase() === label.toLowerCase()) return
      elem.onclick = e => {
        e.stopPropagation()
        e.preventDefault()
        if (
          typeof _is_shift_click == 'function' &&
          _is_shift_click(e) &&
          typeof _send_open_tag == 'function' &&
          _send_open_tag(tag, () => MindBox.set(tag, { scroll: true }))
        )
          return
        MindBox.set(tag, { scroll: true })
      }
    })

    // handle clicks on urls
    _wire_row_links(div)

    // handle click on list item
    div.onclick = e => {
      // debug('onclick')
      e.stopPropagation() // do not propagate click to item
      e.preventDefault()

      // ignore clicks too close to an item being let go
      // except when the item was also just grabbed, in which case the click should be handled
      if (
        Date.now() - last_unchoose_time < 250 &&
        Date.now() - last_choose_time > 500
      )
        return
      // an item deleted while its row was pressed (the row stays until the pointer is up): its
      // fields throw, and there is nothing to select
      if (!_item(item.id, { silent: true })) return

      // the selection is the todo LINE (raw bytes in the item), not the row's snippet: the
      // snippet is a display slice, up to 200 characters across lines with the bridge's _log
      // block dropped, which a task's tree and log make non-contiguous in the item's text (the
      // app then logged "could not find text" on a [done] task's row and selected nothing)
      // (a chat that became a todo: the stretch of its question that the row shows)
      // by its PLACE in the item's text: the words of a question can stand in the item's name
      // too, and a selection by text takes the first occurrence. Where the place is not found,
      // nothing is selected (the item is still selected by the same checked path)
      const selection = question ? _question_range(item, question.raw) : _todo_line(orig_text)
      // every press on a row SELECTS its item (_select_item), whether already shown or not, and
      // never opens an editor in this window or another (2026-12-21; the owner: "disable todoer
      // tap-to-edit for more consistent behavior (of scrolling to item) with notifications"):
      // item.select() targets the item by its NAME (the unique label when it has one, else the id
      // reference), scrolls it into view when out of view (matching notifications, while skipping
      // the query/history write when already selected), and marks `selection` for if the item
      // itself is later tapped to edit. Shift+click with another window open links if needed,
      // switches this window to the list, and opens the item in the other window
      const shift = !!item.saved_id && typeof _is_shift_click == 'function' && _is_shift_click(e)
      _select_item(item, selection, !!question, shift, false, true)
    }
  }

  // fixed orange first row of the main list while do-not-disturb is on (outside .list so
  // row keys and order save never see it; drop-only target below for main-list todos)
  let dnd_row = null
  if (is_main && dnd_on) {
    dnd_row = widget._dnd_row = _dnd_row(held_ids.size)
  }

  const item_for_elem = e => _item(e.getAttribute('data-id'))
  if (delegated) {
    // fixed delegated order: fresh (fresh_at desc), bells (surfaced_at desc), busy (updated desc), waiting (wake asc, updated desc), tie by saved_id ?? id
    const desc = (a, b) => (a == b ? 0 : a == null ? 1 : b == null ? -1 : b - a)
    const asc = (a, b) => (a == b ? 0 : a == null ? 1 : b == null ? -1 : a - b)
    Array.from(list.children)
      .sort((ea, eb) => {
        const a = delegated_keys.get(ea), b = delegated_keys.get(eb)
        return (
          a.group - b.group ||
          (a.group == -1 ? desc(a.fresh_at, b.fresh_at) : a.group == 0 ? desc(a.surfaced_at, b.surfaced_at) : a.group == 1 ? desc(a.updated, b.updated) : asc(a.wake, b.wake) || desc(a.updated, b.updated)) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
        )
      })
      .forEach(e => list.appendChild(e))
  } else if (scored_rows) {
    // scored snoozed list: Someday asks above dated days (-Infinity), then local return day asc, measured decisions and asks (integer stake*odds or ask*100 desc, 100 when odds omitted, explicit 0 kept, then plain stake or swing desc), answers (hinge hundredths desc, plain 0), bare decisions, outcomes (score desc), stored instant asc, ordinal saved_id ?? id (ordinary someday then malformed last)
    scored_rows
      .sort((a, b) => (a.day !== b.day ? a.day - b.day : a.rank - b.rank || b.value - a.value || b.plain - a.plain || a.until - b.until || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)))
      .forEach(r => list.appendChild(r.elem))
  } else if (snoozed) {
    // reorder snooze list items based on snooze times
    sort_by(
      Array.from(list.children),
      e => item_for_elem(e)._global_store._todoer.snoozed
    ).forEach(e => list.appendChild(e))
  } else if (have_unsnoozed) {
    // reoder unsnoozed items to top based on negative unsnooze time
    sort_by(
      Array.from(list.children),
      e => -(item_for_elem(e)._global_store._todoer?.unsnoozed ?? 0)
    ).forEach(e => list.appendChild(e))
    // trigger a save to remove unsnooze times and switch to custom ordering
    // setTimeout(() => list.sortable.save())
  }

  // mount optional DND row, populated list, and bins once after detached build & sort
  if (dnd_row) widget.appendChild(dnd_row)
  widget.appendChild(list)
  Object.values(bins).forEach(bin => widget.appendChild(bin))

  // trigger save in each render in case new items/ordering have changed
  // also removes unsnooze times & switches snoozed items to custom ordering
  if (is_main) setTimeout(() => list.sortable.save())

  const watch = typeof _touch_watch == 'function' ? _touch_watch() : null // independent of Body-only reader watch
  _suppress_touch_context_menu(list) // a touch long press must not open the context menu
  _grab_on_sideways_touch(list, watch) // a quick sideways touch grabs its row without the delay

  // track unchoose (i.e. "ungrab") time to ignore click events too close to it
  // NOTE: this requires positive "delay" option (including non-touch devices)
  let last_choose_time = 0
  let last_unchoose_time = 0
  let chosen = false // also track chosen state to ignore unchoose-only events

  // a bin takes a row only when the row is dragged INTO it (the owner, 2026-12-16: a row grabbed
  // on the right "can be already on top of bin so it can't be dropped again at the same place").
  // The bins open over the right part of the list, so a row pressed there had a bin under the
  // pointer at once: Sortable put it in within a few tens of ms of the drag's start, and a release
  // ran the bin's action. A drag pressed and started at or right of the list's edge (onStart, with
  // the bins laid out) now puts the bins to sleep: they refuse the row (their `put` below, which
  // covers both of Sortable's ways in: the element under the pointer and the nearest empty
  // list) and are drawn grey (todoer-widget.html). They wake once the pointer is left of the
  // list's right edge; a release in place before that leaves the row where it was. The moves are
  // heard on the document on the start event's own type (pointer, touch or mouse move, Sortable's
  // own choice for this browser)
  let press_x = null, wake_type = null
  const event_x = ev => (ev?.touches?.[0] ?? ev?.changedTouches?.[0] ?? ev)?.clientX
  const wake_bins = ev => {
    const x = ev.isPrimary === false ? null : event_x(ev)
    if (typeof x == 'number' && x < list.getBoundingClientRect().right) wake_off()
  }
  const wake_off = () => {
    widget.classList.remove('bins-asleep')
    press_x = null
    if (!wake_type) return
    document.removeEventListener(wake_type, wake_bins, true)
    wake_type = null
  }

  // initialize sortable objects attached to list elements
  // we destroy objects as elements are removed on re-render (see above)
  // otherwise dragging items on a re-rendered list can cause flickering
  list.sortable = Sortable.create(list, {
    group: widget.id,
    sort: is_main, // no in-list reordering for fixed lists (delegated, snoozed)
    animation: 150,
    delay: 250,
    delayOnTouchOnly: true,
    // delay: navigator.maxTouchPoints > 0 ? 250 : 150, // faster on non-touch
    fallbackTolerance: 5, // fixes undesired drag during click on short-delay settings, see doc
    // touchStartThreshold: 5, // for touch devices only, see docs
    store: !is_main
      ? null /* disabled for fixed lists (delegated, snoozed) */
      : {
          get: () => {
            // persisted order (mapped to tab ids), with unstored rows (newly drawn first,
            // then remembered in this widget's prior draw) kept ahead of it; unsnooze order
            // applies within each group so a second redraw with the same inputs draws the
            // same order and a soft touch on selection (item.time) cannot move an unstored row
            const unsnoozed = id =>
              -(
                _item(id, { silent: true })?._global_store._todoer?.unsnoozed ??
                0
              )
            const stored = (
              widget_item._global_store._todoer?.[storage_key]?.split(',') ?? []
            )
              .filter(id => id)
              .map(id => _item(id, { silent: true })?.id ?? id)
            const seen = new Set(stored)
            const prior = (
              widget_item.store._todoer.order?.[widget.id] ?? []
            ).filter(id => members.has(id) && !seen.has(id))
            for (const id of prior) seen.add(id)
            const fresh = [...members].filter(id => !seen.has(id))
            return [
              ...sort_by([...fresh, ...prior], unsnoozed),
              ...sort_by(stored, unsnoozed),
            ]
          },
          set: sortable => {
            // dispatch task to ensure that all items have been saved
            dispatch_task(
              `save.${widget.id}.${storage_key}`,
              () => {
                if (list.parentElement != widget) return null // cancel (removed)
                // keep repeating while dragging so a waiting retry does not read temporary DOM order
                if (widget.classList.contains('dragging')) return
                // console.debug(`saving list ${storage_key} in ${widget.id}`)

                // determine saved (permanent) ids for global store
                const items = sortable
                  .toArray()
                  .map(id => _item(id, { silent: true }))
                if (items.some(it => !it)) return null // row deleted before re-render detached this list
                const saved_ids = items.map(it => it.saved_id)
                const gs = widget_item._global_store // saved manually below
                gs._todoer ??= {}
                // one decision per turn (see _order_save_step): the writes below wait for the
                // server-confirmed, currently served corpus, past a resume hold, with every
                // listed item saved
                const step = _order_save_step({ confirmed: _corpus_current(window), held: _held(), saved_ids, todoer_store: gs._todoer })
                if (step == 'wait') return // try again later
                if (step == 'blocked') {
                  // a newer build wrote the store: this one stops writing orders (once told;
                  // logged every time, so a trace shows the refusal); null ends the save task
                  // (a later render schedules the next attempt)
                  debug(`order save of ${storage_key} refused: a newer build wrote the store`)
                  if (!_todoer.store.reload_notice) {
                    _todoer.store.reload_notice = true
                    alert('please reload to keep your todo order (todoer update required)')
                  }
                  return null
                }

                // store the merged order under storage_key: drop ids resolved to a held item that
                // is no row now under storage_key when this tab saw it at its last save (observed
                // departure); unresolved ids and rows this tab never displayed always stay
                const prev_state = clone_deep(gs._todoer) // to detect changes
                const kept = _order_kept(widget_item, storage_key)
                const was_map = ((widget_item.store._todoer ??= {}).was ??= {})
                const was = was_map[storage_key]
                const drop =
                  kept && was
                    ? id => {
                        if (!was.has(id)) return false
                        const it = _item(id, { silent: true })
                        return !!it && it.saved_id != null && String(it.saved_id) == id && !kept.has(it.id)
                      }
                    : null
                gs._todoer[storage_key] = _merged_order(saved_ids, gs._todoer[storage_key], drop, replies_omitted && !widget._orderAfterDrag)
                gs._todoer = pick_by(gs._todoer, v => typeof v != 'string' || v.length > 0)
                gs._todoer.version = TODOER_VERSION
                if (kept) {
                  const now = new Set()
                  for (const tid of kept) {
                    const sid = _item(tid, { silent: true })?.saved_id
                    if (sid != null) now.add(String(sid))
                  }
                  was_map[storage_key] = now
                }

                // clear unsnoozed flags/times and any wake mark to prevent custom order override
                each(saved_ids, id => {
                  const todoer = _item(id, { silent: true })?._global_store._todoer
                  if (todoer?.unsnoozed || todoer?.wake) {
                    const store = _item(id).global_store._todoer
                    delete store.unsnoozed
                    delete store.wake
                  }
                })

                // save changes (if any) to global store
                // note invalidation is unnecessary since element controls storage
                if (!equal(prev_state, gs._todoer)) {
                  console.debug(`saving list ${storage_key} in ${widget.id}`)
                  widget_item.save_global_store({
                    invalidate_elem_cache: false,
                  })
                }
                delete widget._orderAfterDrag // the drag's order is persisted (or was already)
                return null // finish repeating task
              },
              0,
              1000
            ) // try now and every 1s until saved
          },
        },
    forceFallback: true, // fixes dragging behavior, see https://github.com/SortableJS/Sortable/issues/246#issuecomment-526443179
    preventOnFilter: false,
    filter: e => {
      if (!e) return false
      const touch = e.type == 'touchstart' || (e.type == 'pointerdown' && e.pointerType == 'touch')
      if (!touch) {
        list._todoer_touch_press = false
        return false
      }
      const multi =
        (e.type == 'touchstart' && (e.touches?.length ?? 0) >= 2) ||
        (e.type == 'pointerdown' && e.isPrimary === false)
      if (multi || watch?.disarmed) {
        list._todoer_touch_press = false
        return true
      }
      list._todoer_touch_press = true
      return false
    },
    onChoose: e => {
      // debug('onChoose', e.originalEvent.clientX, e.originalEvent.clientY)
      chosen = true
      last_choose_time = Date.now()
      press_x = e.originalEvent?.pressX ?? event_x(e.originalEvent)
      // widget.classList.add('dragging')
    },
    onStart: e => {
      // debug('onStart', e.originalEvent.clientX, e.originalEvent.clientY)
      if (typeof window != 'undefined') {
        window._haptic?.cancel?.()
        window._haptic?.('medium')
      }
      // end any scroll hold on this widget before sizing the bins so a dragged row cannot reach
      // a bin clipped below the held box; no scroll here since the reader is dragging in view
      if (widget._heightHeld) {
        delete widget._heightHeld
        widget.removeAttribute('data-height-held')
        widget.style.removeProperty('--todoer-held-height')
        const r = typeof window != 'undefined' ? window._todoer_reader : null
        r?.held?.delete(widget)
        if (r?.held && !r.held.size && r.timer != null) { clearInterval(r.timer); r.timer = null }
      }
      widget.classList.add('dragging')
      // hold the list's drag-start height so moving a row into a bin keeps the bins' height
      if (list.style) {
        list.style.minHeight = ''
        const h = typeof getComputedStyle == 'function' ? parseFloat(getComputedStyle(list).height) : list.offsetHeight
        if (h > 0) list.style.minHeight = `${h}px`
      }
      const x = event_x(e.originalEvent), type = e.originalEvent?.type
      if (typeof press_x == 'number' && typeof x == 'number' && type && Math.min(press_x, x) >= list.getBoundingClientRect().right) {
        widget.classList.add('bins-asleep')
        document.addEventListener((wake_type = type), wake_bins, true)
      }
    },
    onUnchoose: e => {
      // debug('onUnchoose')
      // note on a regular click, onUnchoose is called w/o onChoose (may be bug)
      const was_chosen = chosen
      if (chosen && !(list._todoer_abort_ev && e.originalEvent === list._todoer_abort_ev)) last_unchoose_time = Date.now()
      chosen = false
      list._todoer_touch_press = false
      const dragged = widget.classList.contains('dragging') // a drag started (onStart), not a mere press or click
      if ((was_chosen || dragged) && typeof window != 'undefined') window._todoer_last_release = Date.now()
      // a cancelled touch never acts, wherever the row is: in a bin, on the orange row, or back in the list
      const refused = dragged && (e.originalEvent?.type == 'touchcancel' || _dnd_release_refused(e, dnd_row) || _bin_release_refused(e, bins, list))
      if (refused) widget._dndRefused = true
      else delete widget._dndRefused
      widget.classList.remove('dragging')
      if (list.style?.minHeight) {
        list.style.minHeight = ''
        if (!list.getAttribute?.('style')) list.removeAttribute?.('style')
      }
      if (dragged && widget.classList.contains('bins-asleep') && e.originalEvent?.type == 'mouseup') {
        // mouseup over a sibling bin targets the click at the widget itself, bypassing the row's stop
        const drop_click = ev => ev.target === widget && (ev.stopPropagation(), widget.removeEventListener('click', drop_click))
        widget.addEventListener('click', drop_click)
        setTimeout(() => widget.removeEventListener('click', drop_click), 0)
      }
      wake_off()
      // the drag's result, for every render of this widget until a save persists it (see
      // __render and the save task's end), for a drop back INTO the list only: a rebuilt list
      // would otherwise hand the save the STORED order (the renders pending from the drag run
      // after Sortable's end and the old instance's save(), timers; the old save task cancels
      // itself on its detached list), and a save that waits (an unconfirmed or held corpus)
      // would lose the drag to any render meanwhile. a bin took the row otherwise, and a
      // refused or cancelled bin drop restores it, which a hint without it would move to the head.
      // a started drag only: Sortable fires unchoose for a plain click too (a press without a
      // move), which saves nothing, so a hint recorded then would outlive it and a later remote
      // reorder's render would apply it and persist it (review 0)
      if (is_main && dragged && !refused && e.to == list) {
        widget._orderAfterDrag = list.sortable.toArray()
        ;(widget_item.store._todoer.order ??= {})[widget.id] = widget._orderAfterDrag
      }
      // trigger the pending renders, this widget's and every other widget's deferred by this
      // drag or press (see __render), each with the item it was asked for
      _run_deferred_renders()
    },
    onEnd: e => {
      // debug('onEnd')
      // widget.classList.remove('dragging')
      const id = e.item.getAttribute('data-id')
      const item = _item(id, { silent: true })
      const kind = delegated ? 'delegated' : snoozed ? 'snoozed' : 'main'
      const restore = (defer = false) => {
        const cur = id != null && id !== '' ? _item(id, { silent: true }) : null
        if (list.parentElement == widget && cur && (e.item.getAttribute('data-waits') ? _waits(cur) : _todo_list(cur) == kind)) {
          list.insertBefore(e.item, list.children[e.oldIndex])
          return true
        }
        defer ? setTimeout(_rerender_todoer_widgets) : _dnd_schedule_render()
        return false
      }
      const refused = !!widget._dndRefused
      delete widget._dndRefused
      if (refused) {
        e.item.remove()
        restore(true)
        return
      }
      if (
        e.to == list &&
        item &&
        Number.isInteger(e.oldIndex) &&
        Number.isInteger(e.newIndex) &&
        e.oldIndex >= 0 &&
        e.newIndex >= 0 &&
        typeof window != 'undefined'
      ) {
        window._haptic?.('light')
      }
      if (e.item.getAttribute('data-waits')) {
        // a row that is not a todo. The done bin clears it, with nothing written into the item.
        // The cancel bin deletes the item, always after the app's question. The snooze and the
        // agent bin are a todo's: the row goes back where it was, with the word a todo's bins
        // have for an item that is none (_task_target). A refusal puts the row back too
        if (e.to == list) return
        e.item.remove()
        if (!item) return // gone while its row was held: the list is drawn again without it
        const back = () => void list.insertBefore(e.item, list.children[e.oldIndex])
        const key = e.item.getAttribute('data-wait-key') // the reply the row showed
        if (e.to == done_bin) _clear_waiting(item, key) || back()
        else if (e.to == cancel_bin) _after_delete(_delete_listed(item, true), back)
        else {
          if (e.to == agent_bin || e.to == snooze_bin) _task_target(item, e.to == agent_bin ? 'delegate' : 'snooze')
          back()
        }
        return
      }
      if (e.to == agent_bin) {
        // a delegation (or a re-delegation from the delegated list): the command document is
        // the acceptance; the row moves through the overlay once it is enqueued
        agent_bin.firstChild.remove()
        Promise.resolve(
          _delegate(item).then(ok => {
            if (!ok) {
              if (delegated) {
                if (list.parentElement == widget) __render(widget, widget_item)
              } else list.insertBefore(e.item, list.children[e.oldIndex])
            }
          })
        ).catch(() => {})
      } else if (e.to == owner_bin) {
        owner_bin.firstChild.remove()
        Promise.resolve(
          _takeback(item).then(ok => {
            if (!ok && list.parentElement == widget) __render(widget, widget_item)
          })
        ).catch(() => {})
      } else if (e.to == cancel_bin) {
        cancel_bin.firstChild.remove()
        // (a deletion refused or declined leaves the item: its row goes back, as a reply's row does)
        _after_delete(_delete_listed(item), () => void list.insertBefore(e.item, list.children[e.oldIndex]))
        // alternative (not enabled): delete only a todo whose snippet is whole, else keep it:
        // item.write(item.text.replace(/#todo\b/g, '#cancelled'), '')
        // // log if logger exists
        // if (_exists('#logger'))
        //   MindBox.create('/log cancelled ' + e.item._log_text)
      } else if (e.to == done_bin) {
        _complete_todo(item, e.item._log_text, {
          back: () => void list.insertBefore(e.item, list.children[e.oldIndex]),
          gone: () => void done_bin.firstChild.remove(),
          on_complete: () => { if (typeof window != 'undefined') window._haptic?.('success') },
        })
      } else if (e.to == snooze_bin) {
        snooze_bin.firstChild.remove()
        if (snoozed) {
          _unsnooze(item, true, { wake: 'owner' }) // the owner's own drag out of the snoozed list
        } else {
          // the answer is {time, notify} for a snooze or {wait: true} for an explicit wait (see _snooze_close)
          Promise.resolve(
            _snooze_dialog(item ?? (id != null && id !== '' ? { id } : null)).then(answer => {
              if (answer?.wait) return void (_dnd_wait(id) || restore())
              if (!is_number(answer?.time)) return void list.insertBefore(e.item, list.children[e.oldIndex])
              const cur = id != null && id !== '' ? _item(id, { silent: true }) : null
              if (cur) _snooze(cur, answer)
            })
          ).catch(() => {})
        }
      } else if (dnd_row && e.to == dnd_row) {
        e.item.remove()
        const on = _dnd_on()
        if (!(on && _dnd_wait(id, { require_on: true })) && restore(true) && !on) setTimeout(_rerender_todoer_widgets)
      }
    },
  })

  for (const elem of Object.values(bins))
    elem.sortable = Sortable.create(elem, { group: { name: widget.id, put: (_to, from) => from.el === list && !widget.classList.contains('bins-asleep') } })
  if (dnd_row)
    dnd_row.sortable = Sortable.create(dnd_row, {
      group: { name: widget.id, pull: false, put: (_to, from, el) => from.el === list && !el.getAttribute('data-waits') },
      sort: false,
      draggable: '.list-item-container',
    })

  // a drag's order not yet persisted (see onUnchoose) puts the rows in that order at every
  // render until the list's save persists it (the save task deletes it); rows the order lacks
  // (a row a bin took, a row that arrived meanwhile) stay ahead of it, as Sortable's sort
  // leaves them
  if (widget._orderAfterDrag && is_main) list.sortable.sort(widget._orderAfterDrag)
  if (is_main)
    (widget_item.store._todoer.order ??= {})[widget.id] = Array.from(
      list.children
    )
      .map(e => e.getAttribute('data-id'))
      .filter(Boolean)

  // reconcile marks, visibility observer, and strip buttons when Item.svelte restores this cached
  // widget from cache-div after a query change that removed and re-mounted it
  widget._resize = () => {
    if (typeof window != 'undefined' && typeof window._todoer_vis_refresh == 'function') return void window._todoer_vis_refresh(widget)
    if (typeof _watch_list_visibility == 'function') _watch_list_visibility(widget)
    if (typeof _sync_marks == 'function') _sync_marks()
    if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
  }

  // (the reader's place, see above) for an unheld list wholly above the reader, any movement of
  // its bottom edge of at least 1 CSS px that remains after layout is requested of the scroll
  // (none remains where the engine anchored). read here, before the work below can lay the page
  // out; a held box is skipped here and released once scrolling rests (see _hold_height)
  if (!widget._heightHeld && bottom_before <= 0) {
    const moved = widget.getBoundingClientRect().bottom - bottom_before
    if (Math.abs(moved) >= 1) document.body.scrollTop += moved
  } else if (
    !widget._heightHeld &&
    row_anchor &&
    !widget._orderAfterDrag &&
    list.parentElement === widget &&
    widget.isConnected !== false
  ) {
    const next_rows = Array.from(list.children ?? [])
    let next_idx = -1
    let anchor_count = 0
    for (let j = 0; j < next_rows.length; j++) {
      if (next_rows[j].getAttribute?.('data-id') === row_anchor.id) {
        next_idx = j
        anchor_count++
      }
    }
    if (anchor_count === 1) {
      let crossed = false
      for (let j = 0; j < next_rows.length; j++) {
        if (j === next_idx) continue
        const id = next_rows[j].getAttribute?.('data-id')
        if (!id) continue
        const side = row_anchor.prev_side.get(id)
        if (side !== undefined && (side === 3 || (side === 1) !== (j < next_idx))) {
          crossed = true
          break
        }
      }
      if (!crossed && !list._todoer_touch_press && can_row_anchor(Date.now())) {
        const vp_after = read_viewport()
        const vp_stable =
          !!vp_after &&
          Math.abs(vp_after.top - row_anchor.vp_top) < 0.5 &&
          Math.abs(vp_after.left - row_anchor.vp_left) < 0.5 &&
          Math.abs(vp_after.width - row_anchor.vp_width) < 0.5 &&
          Math.abs(vp_after.height - row_anchor.vp_height) < 0.5 &&
          Math.abs(vp_after.scale - row_anchor.vp_scale) <= 0.01
        const bounds_after = vp_stable ? read_scroll_bounds() : null
        if (bounds_after) {
          const after_rect = next_rows[next_idx].getBoundingClientRect?.()
          if (
            after_rect &&
            Number.isFinite(after_rect.top) &&
            Number.isFinite(after_rect.bottom) &&
            after_rect.height > 0 &&
            after_rect.width > 0
          ) {
            const moved = (after_rect.top - vp_after.top) - (row_anchor.top - row_anchor.vp_top)
            if (Math.abs(moved) >= 1) {
              const target = Math.min(bounds_after.max, Math.max(bounds_after.min, bounds_after.cur + moved))
              if (Math.abs(target - bounds_after.cur) >= 1) document.body.scrollTop = target
            }
          }
        }
      }
    }
  }
  // the bin buttons follow the list as drawn: a row that came or went for the selected item
  if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
  if ((delegated || snoozed) && typeof _sync_item_meta == 'function') _sync_item_meta()
  if (typeof window != 'undefined' && window._todoer_after_render) window._todoer_after_render(widget, members)

  // NOTE: this is no longer needed w/ 'dragging' class moved to onStart instead of onChoose, preventing the list item div from being shrunk under the cursor prematurely, sending clicks to the widget instead
  // widget.onclick = e => {
  //   // ignore clicks on background (widget) too close to an item being let go
  //   if (Date.now() - last_unchoose_time < 250) {
  //     e.stopPropagation()
  //     e.preventDefault()
  //   }
  // }
}

// logs a completed todo directly through the logger item's _on_command_log without MindBox
// command dispatch (keeping the box's text and history untouched): appends into an existing daily
// log item, or creates today's daily log item via programmatic window._create and runs its init.
// Errors are written to the console and never fail the completion
function _log_done(log_text) {
  try {
    const logger = _item('#logger', { silent: true })
    if (!logger || typeof logger.eval != 'function') return
    const log = logger.eval("typeof _on_command_log == 'function' ? _on_command_log : null")
    if (typeof log != 'function') return
    const res = log('done ' + log_text)
    if (res && typeof res.text == 'string') {
      const created = window._create(res.text, { edit: false })
      if (created && typeof res.init == 'function') res.init(created)
    }
  } catch (e) {
    console.error(`todoer: logging completed todo failed: ${e?.message ?? e}`)
  }
}

// completes a todo: what a drop of its row on the done bin does, and a press on the done button.
// `log_text` is what the row logs; `back` puts a dragged row back where it was (before any word
// to the owner) and `gone` takes it out of the bin, each called where the drop's own code did it;
// a press has no row to move. True where the todo is completed, or was completed already
function _complete_todo(item, log_text, { back = () => {}, gone = () => {}, report = alert, max_whole = null, log = _log_done, on_complete = null } = {}) {
  // a todo dropped on the done bin is NEVER deleted (the owner, 2026-11-17): its todo
  // tag becomes #done whatever its length and whether the item is named, and the item
  // stays with all it holds. until then only a row whose snippet had been cut was
  // rewritten and every other one was deleted: a task with its agent's tree and log
  // (the snippet reads the tree as a token and drops the log), a saved item with a
  // unique label after the app's "Delete ...?". no deletion, so that question is gone;
  // the app's own question before a whole-item write of 262,144 UTF-16 units or more
  // is still asked (write() below).
  // gate ALL side effects (DOM removal, /log) on an ACCEPTED mutation (review 151
  // §2.4): the fail-closed branch must not report completion, and item.write's
  // boolean result is the acceptance signal (a refused write must not log as done)
  const grammar = window._grammar
  const refusal = _complete_refusal(item)
  if (refusal) {
    // without the grammar: FAIL CLOSED, never raw (review 150 §2.4), for every todo now: a raw
    // rewrite could alter #todo bytes inside a vault_result candidate. With an open editor that
    // holds the owner's draft (item.text is assigned when editing ends): a whole-item write would
    // replace the editor's text, so nothing is written; with nothing typed there is no draft to
    // lose, and the write below is saved at once (the owner, 2026-11-24: refused only when what
    // is typed differs from what is saved). Either way the dragged row is restored (the snooze
    // branch's cancellation idiom), so that the widget matches the unchanged item
    back()
    report(refusal)
    return false
  }
  // over the GRAMMAR VIEW (review 149 §2): a #todo inside a vault_result candidate
  // must not be rewritten, and the raw envelope must survive. the todo TAG and nothing
  // else (reviews 0 to 2 of 2026-11-17): the VISIBLE tags the app indexes as #todo
  // become #done, through the app's tag grammar (_replace_tags), so a longer tag
  // (#todo-list, which can be the item's own label), a code span or block (the
  // bridge's _log) and a url's fragment are left as written. the app parses tags from
  // the LOWERCASED view, so the tags are matched over a copy of the view with its ASCII
  // capitals folded (the same length, so an offset in it is the view's; toLowerCase()
  // would not do: it makes two characters of an İ) and edited in the view itself: the
  // tag in any case (#ToDo), and a stylesheet or script written in capitals (<STYLE>)
  // skipped as the parser skips it (the replacer's exclusions name those elements in
  // lower case). the parser also ends a tag at a `#` (#todo#x is the tag #todo), which
  // the replacer's delimiter does not list: in the copy that `#` reads as a `.`, a
  // delimiter of the same width, so the tag is matched and the text after it is read as
  // the parser reads it (#done#x; an eval macro that starts right after that `#` is
  // skipped: a pattern that took the `#` suffix took the macro's first character with
  // it, and the macro's own text was edited). the HIDDEN form #_todo is kept on
  // purpose: the parser records it as a hidden dependency on #todo, which #_done would
  // retarget (the render takes an item for a todo by its visible tags).
  // two cases wait for the app's parser and its replacer to agree: a stylesheet whose
  // element has attributes (<style media="print"> #todo {} </style>) is still changed,
  // since the app itself indexes that selector as the tag; and a tag glued to an eval
  // macro whose text holds a #todo keeps a visible #todo in the index, the macro being
  // preserved
  let tags = 0
  const text = grammar.edit(item.text, view => {
    const spans = [] // where each todo tag starts in the view
    _replace_tags(
      view.replace(/[A-Z]/g, c => c.toLowerCase()).replace(/#todo#/g, '#todo.'),
      '(^|\\s|\\()#todo',
      (m, pfx, offset) => void spans.push(offset + pfx.length)
    )
    tags = spans.length
    const kept = [] // the view's text around the tags, joined by the new tag once
    let end = 0
    for (const at of spans) {
      kept.push(view.slice(end, at))
      end = at + 5
    }
    return [...kept, view.slice(end)].join('#done')
  })
  if (!tags) {
    // no todo tag left: completed elsewhere while this row was dragged (another tab,
    // the bridge; the widgets' renders wait for the drag's end). nothing to write, and
    // no second completion to log: the row just goes
    gone()
    return true
  }
  if (max_whole != null && text.length >= max_whole) {
    back()
    report(`item is too large to complete quietly (${text.length} chars; limit ${max_whole})`)
    return false
  }
  // write() returns false in read-only mode, or when the app's question before a
  // large write (above) is declined. The save is asked for: the app leaves a write into an
  // item whose editor is open unsaved by default (the owner decides when an edited item is
  // saved), and here that editor holds no draft
  const completed = item.write(text, '', { skip_save: false }) === true
  if (!completed) {
    back()
    report(`could not complete todo (mutation refused) for ${item.name}`)
    return false
  }
  on_complete?.()
  // a completed todo's snooze and its reminder (the snooze dialog's box) are cleared:
  // the sweep walks every item, and at the snooze time it would unsnooze the kept item
  // and could show its reminder for work already done. not through _unsnooze, which
  // marks the item unsnoozed and calls the unsnooze listeners
  const snooze = item._global_store._todoer
  if (snooze?.snoozed || snooze?.notify || snooze?.wake) {
    const store = item.global_store._todoer // reading global_store saves the store
    store.snoozed = 0
    delete store.notify
    delete store.wake
  }
  gone()
  // log directly through the logger item if installed (never through MindBox command dispatch)
  log(log_text)
  return true
}

Date.prototype.toInputValue = function () {
  if (!Number.isFinite(this.getTime())) return ''
  const year = this.getFullYear()
  if (year < 0) return ''
  const pad = (n, len = 2) => String(n).padStart(len, '0')
  return `${pad(year, 4)}-${pad(this.getMonth() + 1)}-${pad(this.getDate())}T${pad(this.getHours())}:${pad(this.getMinutes())}`
}

// pure movement over the snooze dialog's rows of horizontal middles: nothing lit starts at the
// first button on any arrow; left and right stop at each row's ends; up and down take the stop
// nearest by horizontal middle in the adjacent row
function _snooze_move(rows, pos, dir) {
  if (!rows.length || !rows[0]?.length) return null
  if (!pos) return dir == 'ArrowLeft' || dir == 'ArrowRight' || dir == 'ArrowUp' || dir == 'ArrowDown' ? [0, 0] : null
  const [r, c] = pos
  if (dir == 'ArrowLeft') return [r, Math.max(0, c - 1)]
  if (dir == 'ArrowRight') return [r, Math.min(rows[r].length - 1, c + 1)]
  const nr = dir == 'ArrowUp' ? r - 1 : dir == 'ArrowDown' ? r + 1 : -1
  if (nr < 0 || nr >= rows.length) return [r, c]
  const x = rows[r][c]
  let best = 0
  for (let i = 1; i < rows[nr].length; i++) if (Math.abs(rows[nr][i] - x) < Math.abs(rows[nr][best] - x)) best = i
  return [nr, best]
}

// key value as the snooze dialog reads it: keeps a real key (preserving dictated characters on
// remapped keycodes), and falls back to physical code when key is missing or Unidentified (soft
// keyboards, matching app src/event_key.ts)
function _snooze_key(e) {
  const raw = typeof e?.key == 'string' && e.key && e.key != 'Unidentified' ? e.key : typeof e?.code == 'string' ? e.code : ''
  if (raw == 'Space') return ' '
  if (raw == 'NumpadEnter') return 'Enter'
  return raw
}

// the snooze dialog's stops grouped by row, in order: the two rows of time buttons, the date
// field with its snooze button, and the notify box with the someday button beside it
function _snooze_rows(root = document.querySelector('.snooze-modal')) {
  if (!root) return []
  const can_wait = _dnd_can_wait()
  const rows = [...root.querySelectorAll('.row')].map(r =>
    [...r.querySelectorAll('.button')].filter(el => can_wait || el.getAttribute?.('data-label') != 'wait')
  )
  const custom = [root.querySelector('.custom input'), root.querySelector('.custom .button.snooze')].filter(Boolean)
  const notify = [root.querySelector('.notify input'), root.querySelector('.notify .button')].filter(Boolean)
  return [...rows, custom, notify].filter(r => r.length)
}

const SNOOZE_LAST_KEY = 'mindpage_todoer_snooze_last' // localStorage: the device's last snooze choice
const SNOOZE_SOMEDAY = Number.MAX_SAFE_INTEGER // far-future sentinel for "someday" (above every JS Date; safe in older code)
const SNOOZE_SOMEDAY_GLYPH = '∞' // mark text for the exact someday sentinel (tooltip and accessible name keep "someday")
const _is_someday = until => until === SNOOZE_SOMEDAY
const _snooze_count = store => (typeof store?.snooze_count == 'number' && Number.isFinite(store.snooze_count) && store.snooze_count > 0 ? Math.floor(store.snooze_count) : 0)

// last snooze choice remembered on this device through localStorage (shared across windows):
// either one of the time buttons by label ({label}) or a custom date/time by timestamp ({time}),
// else null (also without storage or on unreadable text)
function _snooze_last_read() {
  let raw = null
  try {
    raw = localStorage.getItem(SNOOZE_LAST_KEY)
  } catch (e) {
    return null
  }
  if (!raw || typeof raw != 'string') return null
  let rec = null
  try {
    rec = JSON.parse(raw)
  } catch (e) {
    return null
  }
  if (!rec || typeof rec != 'object' || Array.isArray(rec)) return null
  if (typeof rec.label == 'string' && rec.label && rec.time === undefined) return { label: rec.label }
  if (typeof rec.time == 'number' && Number.isFinite(rec.time) && rec.label === undefined) return { time: rec.time }
  return null
}

// persists the last snooze choice on this device through localStorage (silent without storage)
function _snooze_last_write(choice) {
  try {
    localStorage.setItem(SNOOZE_LAST_KEY, JSON.stringify(choice))
  } catch (e) {}
}

// the snooze dialog, opened for a row dropped on the snooze bin: resolves to {time, notify} or
// {wait: true} for an explicit wait (see _snooze_close; wait omitted where the view cannot hold
// the mode), or to nothing when it is dismissed.
// While one snooze dialog is open or queued, a second request is declined with no answer so the
// visible dialog keeps its keys, clicks, and answer
function _snooze_dialog(target = null) {
  if (_todoer.store._snooze_active) return Promise.resolve()
  let modal = null
  let pos = null
  let lit_el = null
  let last_pt = null
  let shown = false
  let closed = false
  let ready = false
  let dom_pending = false
  const setup = ({ keep_date = false } = {}) => {
    if (ready) return true
    if (closed || !modal || !_modal_visible(modal)) return false
    const root = document.querySelector('.snooze-modal')
    const date = root?.querySelector('.custom input')
    if (!root || !date) return false
    ready = true
    shown = true
    const wait_btn = root.querySelector?.('.button.wait')
    if (wait_btn) wait_btn.hidden = !_dnd_can_wait()
    root.querySelectorAll?.('.button')?.forEach?.(el => el.setAttribute?.('data-haptic', el.classList?.contains?.('disabled') ? 'off' : 'tap'))
    const last = _snooze_last_read()
    let custom_lit = false
    if (!keep_date) {
      if (last?.time != null && last.time >= Date.now() && last.time < 253_402_214_400_000) {
        const formatted = new Date(last.time).toInputValue()
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(formatted)) {
          date.value = formatted
          if (_snooze_input() >= Date.now()) custom_lit = true
        }
      }
      if (!custom_lit) date.value = new Date().toInputValue()
    }
    _snooze_hint()
    if (!keep_date) _on_snooze_input_change()
    if (!lit_el && last) {
      const rows = _snooze_rows(root)
      const snooze = root.querySelector('.custom .button.snooze')
      const notify = root.querySelector('.notify input')
      const light = (r, c) => {
        const el = rows[r]?.[c] ?? null
        if (!el) return
        pos = [r, c]
        el.classList.add('lit')
        lit_el = el
      }
      if (custom_lit && snooze) {
        for (let r = 0; r < rows.length; r++) {
          const c = rows[r].indexOf(snooze)
          if (c >= 0) {
            light(r, c)
            break
          }
        }
      } else if (last.label) {
        for (let r = 0; r < rows.length; r++) {
          const c = rows[r].findIndex(
            el => el !== date && el !== snooze && el !== notify && (el.getAttribute?.('data-label') || el.innerText) == last.label
          )
          if (c >= 0) {
            light(r, c)
            break
          }
        }
      }
    }
    // update validity every second (for Date.now) while this opening stays visible
    _todoer.dispatch_task(
      'snooze-modal-update',
      () => {
        if (closed || !_modal_visible(modal)) return null
        _on_snooze_input_change()
      },
      1000,
      1000
    )
    return true
  }
  const schedule_dom = () => {
    if (closed || ready || dom_pending) return
    dom_pending = true
    _update_dom().then(() => {
      dom_pending = false
      if (!closed && !ready) setup()
    })
  }
  modal = _modal(
    _todoer
      .read('html_snooze_modal')
      .replaceAll('__onclick__', `_item('#todoer').eval('_on_snooze(event)')`)
      .replaceAll('__onchange__', `_item('#todoer').eval('_on_snooze_input_change(event)')`)
      .replaceAll('__onnotify__', `_item('#todoer').eval('_on_snooze_notify(event)')`),
    {
      canConfirm: () => {
        if (modal && !ready && !closed && _modal_visible(modal)) schedule_dom()
        return false // toggled in _on_snooze_input_change
      },
      onConfirm: () => _snooze_close(_snooze_input()),
    }
  )
  _todoer.store._snooze_active = modal
  _todoer.store._snooze_modal = modal
  const saved_id = typeof target?.saved_id == 'string' && target.saved_id ? target.saved_id : null
  const target_id = target?.id != null && target.id !== '' ? target.id : null
  _todoer.store._snooze_target = { modal, saved_id, id: target_id }
  const clear_lit = () => {
    lit_el?.classList.remove('lit')
    lit_el = null
    document.querySelectorAll?.('.snooze-modal .lit')?.forEach(el => el.classList.remove('lit'))
  }
  clear_lit()
  const stop = e => {
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation?.()
  }
  const cleanup = () => {
    if (closed) return
    closed = true
    window.removeEventListener('keydown', on_key, true)
    window.removeEventListener('pointermove', on_pointer, true)
    clear_lit()
    const notify_box = document.querySelector('.snooze-modal .notify input')
    if (notify_box) notify_box.checked = false // the modal keeps an unchanged {@html} DOM across openings
    if (_todoer.store._snooze_active === modal) delete _todoer.store._snooze_active
    if (_todoer.store._snooze_target?.modal === modal) delete _todoer.store._snooze_target
    if (_todoer.store._snooze_modal === modal) delete _todoer.store._snooze_modal
    if (_todoer.store._snooze_cleanup === cleanup) delete _todoer.store._snooze_cleanup
    if (_todoer.store._snooze_setup === setup) delete _todoer.store._snooze_setup
    if (_todoer.store._snooze_select_date === select_date) delete _todoer.store._snooze_select_date
  }
  const select_date = target => {
    if (closed || !_modal_visible(modal) || !lit_el) return
    const root = document.querySelector('.snooze-modal')
    const date = root?.querySelector('.custom input')
    if (!root || !date || target !== date || lit_el === date) return
    const rows = _snooze_rows(root)
    for (let r = 0; r < rows.length; r++) {
      const c = rows[r].indexOf(date)
      if (c >= 0) {
        pos = [r, c]
        lit_el.classList.remove('lit')
        date.classList.add('lit')
        lit_el = date
        return
      }
    }
  }
  const keys = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape', ' ', 'Tab'])
  // capture-phase handler on window for the dialog's lifetime: runs before Modal.svelte's bubble
  // listener so Enter on a lit stop never confirms twice and Escape from a focused date field
  // returns keys to the dialog without closing it
  const on_key = e => {
    if (!_modal_visible(modal)) {
      if (shown) cleanup()
      return
    }
    shown = true
    _todoer.store._snooze_setup?.()
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const key = _snooze_key(e)
    if (!keys.has(key)) return
    if (e.shiftKey && key != 'Tab') return
    const root = document.querySelector('.snooze-modal')
    if (!root) return
    const date = root.querySelector('.custom input')
    if (date && document.activeElement === date) {
      if (key == 'Escape') {
        stop(e)
        date.blur()
        return
      }
      if (key == 'Tab') {
        if (lit_el === date) {
          setTimeout(() => {
            if (!closed && _modal_visible(modal) && document.activeElement && document.activeElement !== date) document.activeElement.blur?.()
          })
        }
        return
      }
      if (key != 'Enter' || !lit_el) return
    }
    if (key == 'Escape' || key == 'Tab') return
    if (key == 'ArrowLeft' || key == 'ArrowRight' || key == 'ArrowUp' || key == 'ArrowDown') {
      stop(e)
      const rows = _snooze_rows(root)
      const middles = rows.map(r =>
        r.map(el => {
          const b = el.getBoundingClientRect()
          return (b.left + b.right) / 2
        })
      )
      pos = _snooze_move(middles, pos, key)
      const next = pos ? rows[pos[0]]?.[pos[1]] ?? null : null
      if (next !== lit_el) {
        lit_el?.classList.remove('lit')
        next?.classList.add('lit')
        lit_el = next
        if (next && next === date) next.focus()
        else if (document.activeElement && root.contains?.(document.activeElement)) document.activeElement.blur?.()
      }
      return
    }
    if (!lit_el) return
    if (key == 'Enter') {
      stop(e)
      if (e.repeat) return
      const notify = root.querySelector('.notify input')
      if (lit_el === notify) return
      const snooze = root.querySelector('.custom .button.snooze')
      if (lit_el === date || lit_el === snooze) {
        const time = _snooze_input()
        if (time >= Date.now()) _snooze_close(time)
        return
      }
      _on_snooze({ target: lit_el })
      return
    }
    if (key == ' ') {
      stop(e)
      if (e.repeat) return
      const notify = root.querySelector('.notify input')
      if (lit_el === notify) {
        notify.checked = !notify.checked
        _on_snooze_notify({ target: notify })
      }
    }
  }
  // capture-phase pointermove on window for the dialog's lifetime: moves the same highlight as
  // the keys on real pointer movement (a first event with nonzero movementX/movementY counts at
  // once, otherwise it only records the place; later events must change screen coordinates),
  // ignores touch, leaves focus untouched, and keeps the highlight when leaving stops
  const on_pointer = e => {
    if (!_modal_visible(modal)) {
      if (shown) cleanup()
      return
    }
    shown = true
    if (e.pointerType == 'touch') return
    const x = e.screenX
    const y = e.screenY
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (!last_pt) {
      last_pt = [x, y]
      const moved = (Number.isFinite(e.movementX) && e.movementX !== 0) || (Number.isFinite(e.movementY) && e.movementY !== 0)
      if (!moved) return
    } else if (x === last_pt[0] && y === last_pt[1]) {
      return
    } else {
      last_pt = [x, y]
    }
    const target = e.target
    if (!target || target === window) return
    const root = document.querySelector('.snooze-modal')
    if (!root || target === root || (root.contains && !root.contains(target))) return
    const label = (target.closest ? target : target.parentElement)?.closest?.('label')
    if (lit_el && (lit_el === target || lit_el.contains?.(target) || label?.contains?.(lit_el))) return
    const rows = _snooze_rows(root)
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < rows[r].length; c++) {
        const el = rows[r][c]
        if (el === target || el.contains?.(target) || label?.contains?.(el)) {
          pos = [r, c]
          if (el !== lit_el) {
            lit_el?.classList.remove('lit')
            el.classList.add('lit')
            lit_el = el
          }
          return
        }
      }
    }
  }
  window.addEventListener('keydown', on_key, true)
  window.addEventListener('pointermove', on_pointer, true)
  _todoer.store._snooze_cleanup = cleanup
  _todoer.store._snooze_setup = setup
  _todoer.store._snooze_select_date = select_date
  modal?.then?.(cleanup, cleanup)
  schedule_dom()
  return modal
}

function _snooze_time(label) {
  switch (label) {
    case '1h':
      return Date.now() + 1 * 60 * 60 * 1000
    case '3h':
      return Date.now() + 3 * 60 * 60 * 1000
    case '6h':
      return Date.now() + 6 * 60 * 60 * 1000
    case '1d':
      return Date.now() + 24 * 60 * 60 * 1000
    case '3d':
      return Date.now() + 3 * 24 * 60 * 60 * 1000
    case '7d':
      return Date.now() + 7 * 24 * 60 * 60 * 1000
    case '28d':
      return Date.now() + 28 * 24 * 60 * 60 * 1000
    case 'tomorrow':
      return _snooze_tomorrow().getTime()
    case 'weekend':
      return _snooze_weekend().getTime()
    case 'next week':
      return _snooze_next_week().getTime()
    case 'someday':
      return SNOOZE_SOMEDAY
    case 'snooze':
      return _snooze_input()
    default:
      fatal('unknown snooze label', label)
  }
}

function _on_snooze(e) {
  _todoer.store._snooze_setup?.()
  const btn = e.target.closest?.('.button') ?? e.target
  const label = btn.getAttribute?.('data-label') || btn.innerText
  if (label == 'wait') return _dnd_can_wait() ? _snooze_close(null, 'wait') : undefined
  const time = _snooze_time(label)
  if (!(time >= Date.now())) alert('future date/time required for snooze')
  else _snooze_close(time, label == 'snooze' ? null : label)
}

function _snooze_input() {
  const value = document.querySelector('.snooze-modal .custom input')?.value
  if (typeof value != 'string') return NaN
  const match = /^(\d{4,})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value)
  if (!match) return NaN
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] ? Number(match[6]) : 0
  const ms = match[7] ? Number(match[7].padEnd(3, '0')) : 0
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) return NaN
  const date = new Date(year, month - 1, day, hour, minute, second, ms)
  if (year < 100) date.setFullYear(year)
  if (date.getFullYear() != year || date.getMonth() != month - 1 || date.getDate() != day) return NaN
  return date.getTime()
}

function _on_snooze_input_change(e) {
  if (e?.target) _todoer.store._snooze_setup?.({ keep_date: true })
  const modal = _todoer.store._snooze_modal
  if (!modal || !_modal_visible(modal)) return
  if (e?.target) _todoer.store._snooze_select_date?.(e.target)
  const can_confirm = _snooze_input() >= Date.now()
  _modal_update(modal, { canConfirm: () => can_confirm })
  const snooze_btn = document.querySelector('.snooze-modal .button.snooze')
  snooze_btn?.classList.toggle('disabled', !can_confirm)
  snooze_btn?.setAttribute?.('data-haptic', can_confirm ? 'tap' : 'off')
}

// the snooze dialog's answer, read before it closes: {time, notify} for a snooze (_snooze), or
// {wait: true} for an explicit wait behind do-not-disturb (_dnd_wait); also remembers this choice
// on this device for the next opening (a time or wait button by its label, a custom date by its time)
function _snooze_close(time, label = null) {
  _todoer.store._snooze_setup?.()
  const notify = !_is_someday(time) && !!document.querySelector('.snooze-modal .notify input')?.checked
  const modal = _todoer.store._snooze_modal
  if (modal) {
    if (typeof label == 'string' && label) _snooze_last_write({ label })
    else if (typeof time == 'number' && Number.isFinite(time)) _snooze_last_write({ time })
  }
  _todoer.store._snooze_cleanup?.()
  if (modal) _modal_close(modal, label == 'wait' ? { wait: true } : { time, notify })
}

// a todo snoozed until `time` with the dialog's box written beside it as `notify` (a desktop
// notification when the snooze ends by its time, see _notify_unsnooze; omitted for someday),
// the snooze count raised by one and first snooze time recorded once (`snooze_count`,
// `snooze_first`), and any surfaced count recorded as seen on `bell` (what _clear_bell writes),
// all in the SAME save of the todo's own store (every device sees them together); an unchecked
// box removes a flag an earlier snooze left
function _snooze(item, { time, notify }) {
  if (typeof _arrival_retire == 'function') _arrival_retire(item?.id)
  const store = (item.global_store._todoer ??= {})
  store.snoozed = time
  if (notify && !_is_someday(time)) store.notify = true
  else delete store.notify
  store.snooze_count = _snooze_count(store) + 1
  if (!(typeof store.snooze_first == 'number' && Number.isFinite(store.snooze_first) && store.snooze_first > 0))
    store.snooze_first = Date.now()
  delete store.wake
  const count = _task_state(item)?.surfaced
  if (count > 0 && !(store.bell >= count)) store.bell = count
  if (typeof _sync_item_meta == 'function') _sync_item_meta()
}

// => snooze_group(name)
// snoozes to "someday" every todo of the group that item `name` heads, returns how many
// | **a group's todos** | the todos that the item names in its own text (not a tag that only an agent's reply in it names), and the todos named under it (`name/...`); a name is one item's own (two items that share a label have none, nor has an item under the reserved label `log`), and never the todo tag itself, which is the label of every todo that begins with it
// | **left alone** | the item itself, a todo already at "someday", a todo that this window lists as delegated, and whatever no list shows as a todo
// | **a link for it** | in the group's own item: `[snooze all](javascript:_snooze_group("name"))` (set at welcome; double quotes: the app's link handler breaks on single ones). A todo's row shows the first 200 characters after its todo tag and cannot draw such a link: in a group todo shorter than that the row shows a "snooze all" that does nothing, and the one in the item is the one that works. A press says in the app's message box how many todos it snoozed.
function snooze_group(name) {
  return _snooze_group_todos(name)?.count ?? 0
}
// the label of the group that item `name` heads and how many of its todos went to "someday" now;
// null, after an alert, where no item has that name
function _snooze_group_todos(name) {
  const label = '#' + String(name ?? '').trim().toLowerCase().replace(/^#/, '')
  const group = label.length > 1 && label != '#todo' ? _item(label, { silent: true }) : null
  if (!group || group.name != group.label) return alert(`snooze_group: no item named ${label}`), null
  // (the grammar view has an agent's regions as tokens, so the tags read here are the item's own)
  const own = _parse_tags(group.read().toLowerCase()).visible
  const names = new Set([..._resolve_tags(label, own), ..._labels(nested => nested.startsWith(label + '/'))])
  let count = 0
  for (const tag of names) {
    const item = tag == '#todo' || tag.startsWith('#_') ? null : _item(tag, { silent: true })
    if (!item || item.id == group.id || item.name != item.label) continue
    const list = _todo_list(item)
    if ((list != 'main' && list != 'snoozed') || _is_someday(item._global_store?._todoer?.snoozed)) continue
    _snooze(item, { time: SNOOZE_SOMEDAY })
    count++
  }
  return { label, count }
}
// what a press of a group's link did, for the app's message box. the box reads its text as markdown:
// the label (the name that the lookup matched, so a tag) is a code span, which a tag cannot close
function _snooze_group_message({ label, count }) {
  return count ? `snoozed ${count} todo${count == 1 ? '' : 's'} of \`${label}\` to someday` : `nothing to snooze in \`${label}\``
}

// the snooze dialog's box changed: a check asks THIS device's notification permission when the
// browser has not asked yet (the box's click is the gesture a browser prompts from; the box is
// the todo's own opt-in, no /notify reason needed), the note under the box following the answer
function _on_snooze_notify(e) {
  _todoer.store._snooze_setup?.()
  if (e?.target?.checked && _notify_permission() == 'default') Promise.resolve(Notification.requestPermission()).then(_snooze_hint, _snooze_hint)
  else _snooze_hint()
}

// the small note under the snooze dialog's box on a device that shows no notification (its
// permission is not granted, or not asked yet while the box is checked: a check asks), with the
// reason as the box's tooltip. The box stands as it is: the notification shows on every device
// whose permission is granted, from its last-used window, whatever this device does
function _snooze_hint() {
  const hint = document.querySelector('.snooze-modal .notify .hint')
  const label = document.querySelector('.snooze-modal .notify label')
  const checked = !!document.querySelector('.snooze-modal .notify input')?.checked
  const permission = _notify_permission()
  const shown = permission == 'granted' || (permission == 'default' && !checked)
  if (hint) hint.innerText = shown ? '' : `(${permission == 'default' ? 'not allowed yet' : permission} on this device)`
  if (label) label.title = shown ? '' : 'this device shows no notification; check the box for a reminder on devices that allow them'
}

function _snooze_tomorrow() {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  date.setHours(8, 0, 0, 0)
  return date
}
function _snooze_weekend() {
  const date = new Date()
  do {
    date.setDate(date.getDate() + 1)
  } while (date.getDay() != 6)
  date.setHours(8, 0, 0, 0)
  return date
}
function _snooze_next_week() {
  const date = new Date()
  do {
    date.setDate(date.getDate() + 1)
  } while (date.getDay() != 1)
  date.setHours(8, 0, 0, 0)
  return date
}

// unsnooze todo item: the sweep's unsnooze once its time came, or an early end (`manual`: the
// owner's own drag/button/key out of the snoozed list, or a ringing bell's unsnooze), which also
// removes the snooze dialog's flag in the same save (an early end notifies no reminder on any
// device, see _notify_unsnooze); the deadline sweep keeps the flag, which every device's notifier reads
function _unsnooze(item, manual = false, { wake = null } = {}) {
  const store = (item.global_store._todoer ??= {})
  const at = Date.now()
  merge(store, { snoozed: 0, unsnoozed: at })
  if (manual) delete store.notify
  if (wake == 'owner') {
    const count = _task_state(item)?.surfaced
    store.wake = { by: 'owner', at, surfaced: typeof count == 'number' && Number.isFinite(count) ? count : 0 }
  } else if (wake) {
    store.wake = { by: wake, at }
  } else {
    delete store.wake
  }
  // invoke unsnooze listeners for each unsnoozed todo item
  // listeners must register on object item('#todoer').store.on_unsnooze
  each(values(_todoer.store.on_unsnooze ?? {}), f =>
    f(item, _extract_todo_snippet(item))
  )
  if (typeof _sync_item_meta == 'function') _sync_item_meta()
}

// whether the snippet runs forward from the #todo tag at `todo_offset` (suffix mode) or backward
// (prefix mode): we prefer suffix, but switch to prefix if it looks "cleaner" (clean means
// alphanumeric for suffix, alphanumeric+punctuation for prefix); the WHOLE text after and before
// the tag decides, and a bracketed marker word right after the tag ([question] etc., the vault
// design 2.4) keeps suffix mode; the marker writer uses the same rule
function _snippet_uses_suffix(text, todo_offset) {
  return (
    !!text.substring(todo_offset + 5).match(/^\s*(\[[a-z]+\]|[\p{L}\d])/u) ||
    !text.substring(0, todo_offset).match(/[\p{P}\p{L}\d]\s*$/u)
  )
}

// the offset of the first #todo tag over the widget's own grammar view, or -1
function _todo_offset(text) {
  let todo_offset = -1
  _replace_tags(text, '(?:^|\\s|\\()#todo', (m, offset) => {
    if (todo_offset < 0) todo_offset = offset
  })
  if (todo_offset < 0) return -1
  while (text[todo_offset] != '#') todo_offset++ // skip leading delimiter
  return todo_offset
}

// the text without its fenced _log blocks (the bridge's task log; the app's opener grammar)
function _without_log(text) {
  return text.replace(/(?:^|\n)[ \t]*```(?:\S+:)?_log(?:_hidden|_removed)?(?::\S*\.\S*)?(?:[ \t][^\n]*)?(?:\n[\s\S]*?)?\n[ \t]*```[ \t]*(?=\n|$)/gi, '')
}

// the todoer build's store stamp (`_todoer.version`, a reserved key): a saved list order carries
// it, and a build older than the one that last wrote the store (the owner's other device, updated
// first) stops writing orders and asks for a reload instead of fighting the newer build's
// membership rules (two writers with different rules re-asserting one key on every delivery
// thrash every tab's order each second). Best effort: the check reads the store this tab holds
// when its save runs, so a save accepted before the newer stamp arrived can still land; increment
// it with every incompatible change to what an order key holds
const TODOER_VERSION = 1

// the order to save for a list: this tab's rows in their DOM order, with the ids the stored
// order carries that this tab does not show kept in place after the known id they followed,
// unless `drop(id)` marks an id as known to have left every widget saving under the same key;
// unresolved ids stay in place so a tab holding part of the items (a partial view, a stale
// device mid-sync, a deleted item) cannot rewrite the others' order, and a render caused by a
// delivery of a settled order reproduces the delivered string and writes nothing. When
// `fresh_first` is true (an automatic save from an untagged main list drawn before welcome's
// reply_seen scan) and `leading` is nonempty, consecutive DOM ids absent from the stored order
// go ahead of `leading` (mirroring store.get) so an omitted leading waiting reply is not
// hoisted above newly added rows; other omitted leading ids follow that fresh prefix in rank
function _merged_order(dom_ids, stored, drop = null, fresh_first = false) {
  const known = new Set(dom_ids)
  const stored_ids = (stored ?? '').split(',').filter(id => id)
  const leading = []
  const after = new Map() // known id -> the unknown ids that followed it in the stored order
  let last = null
  for (const id of stored_ids) {
    if (known.has(id)) last = id
    else if (drop?.(id)) continue
    else if (last === null) leading.push(id)
    else (after.get(last) ?? after.set(last, []).get(last)).push(id)
  }
  let split = 0
  if (fresh_first && leading.length) {
    const stored_set = new Set(stored_ids)
    while (split < dom_ids.length && !stored_set.has(dom_ids[split])) split++
  }
  const out = [...dom_ids.slice(0, split), ...leading]
  for (let i = split; i < dom_ids.length; i++) out.push(dom_ids[i], ...(after.get(dom_ids[i]) ?? []))
  return out.join()
}

// tab ids shown by mounted widgets on `widget_item` that save under `storage_key` (snoozed widgets
// do not save and record `_storage_key == null`), or null if no widgets are mounted under
// `widget_item` (unmounted, cached, or editing) or any mounted widget has not rendered or owes a
// deferred render (fail closed so sibling rows or stale lists never drop)
function _order_kept(widget_item, storage_key) {
  const widgets = widget_item.elem ? Array.from(widget_item.elem.querySelectorAll('.todoer-widget')) : []
  if (!widgets.length || widgets.some(w => w._storage_key === undefined || w._renderOwed)) return null
  const store = widget_item.store._todoer
  const kept = new Set()
  for (const w of widgets)
    if (w._storage_key == storage_key)
      for (const id of store?.items?.[w.id] ?? []) kept.add(id)
  return kept
}

// whether this build must not write orders: the store was last written by a newer build
function _order_blocked(todoer_store) {
  return (todoer_store?.version ?? 0) > TODOER_VERSION
}

// one turn of a widget's order save (its store.set task, polled every second): the corpus must
// be SERVER-CONFIRMED first (window._server_confirmed: a current server revision applied; a
// secondary tab of the shared persistent cache confirms on its own, which the app's editor2 row
// pins), since the save writes the pinned item's store and every listed item's
// cleared unsnooze flag WHOLE from this tab's copies, and until the confirmation those copies
// are whatever the cache last saw: a phone returning after days wrote its stale copies over
// snoozes made elsewhere meanwhile (2026-09-25). a tab loaded offline or on a slow link waits
// as long as it takes, and a drag made before the confirmation keeps its order through the
// renders meanwhile (the order hint, see onUnchoose) and is saved when the wait ends; the
// corpus must also be currently served and past a resume hold (see _corpus_current, _held).
// then every listed item must be saved (an id), and a store stamped by a newer build blocks
// this one (see _order_blocked)
function _order_save_step({ confirmed, held, saved_ids, todoer_store }) {
  if (!confirmed || held) return 'wait'
  if (saved_ids.includes(null)) return 'wait'
  if (_order_blocked(todoer_store)) return 'blocked'
  return 'save'
}

// one tick of the unsnooze sweep (_sweep, the task _on_welcome starts): only the primary instance
// (the most recently focused live tab of the account, across devices) sweeps, and only on a
// server-confirmed corpus while the device reports online, since an unsnooze writes the item's
// store whole from this tab's copy and a stale or offline-queued write lands over a snooze made
// elsewhere meanwhile (2026-09-25); 'wait' tries again at the next tick
function _sweep_step({ primary, confirmed, online, held }) {
  if (!primary) return 'skip'
  if (!confirmed || !online || held) return 'wait'
  return 'sweep'
}

// the sweep's cadence (2026-10-23): a tick at every whole minute of the clock at the latest,
// sooner at a snooze time or a resume hold's end ahead, and in a hidden page at most
// SWEEP_HIDDEN_MS after the tick that schedules it (_sweep_delay)
const SWEEP_PERIOD_MS = 60 * 1000
const SWEEP_HIDDEN_MS = 20 * 1000

// the delay to the sweep's next tick, the number its task returns (the app's dispatch_task runs
// the task again that many ms later): the next whole minute of the clock (the snooze dialog's
// time input sets whole minutes), or sooner the earliest snooze time or resume hold end still
// ahead (`snoozes`, `hold_until`), so a visible page unsnoozes at the time itself; a timer that
// fires a little early on this clock sees the time ahead and ticks again at it, and a time
// already past (a sweep that waited) is retried at the next minute. In a hidden page (`hidden`)
// at most SWEEP_HIDDEN_MS: Chrome's intensive throttling (a loaded page hidden over a minute; a
// chain's timers from its 7th on, a promise's callbacks inside a timer's task included) runs
// them at one wake-up a minute on a fixed grid the page cannot see, and the app's macro
// expansion loop (every 250 ms) wakes the page at every point of it, so a timer due even a few
// ms past one waits for the next: a timer runs up to a minute after it is due, and the gap
// between two ticks stays under SWEEP_PERIOD_MS + SWEEP_HIDDEN_MS, under the resume hold's
// threshold whatever the grid's phase. The old chain (60 s from the end of each run) ticked
// every 120 s there, and every tick re-armed the hold (measured in Chrome 151, 2026-10-23); a
// cap near a whole period still slips once from a tick off the grid (a chain's first throttled
// timer: each re-dispatch starts a new chain), 112 s measured with 55 s
function _sweep_delay({ now, snoozes = [], hold_until = 0, hidden = false }) {
  let next = (Math.floor(now / SWEEP_PERIOD_MS) + 1) * SWEEP_PERIOD_MS
  for (const time of [...snoozes, hold_until]) if (time > now && time < next) next = time
  return hidden ? Math.min(next - now, SWEEP_HIDDEN_MS) : next - now
}

// the corpus this tab's copies come from is server-confirmed AND currently served: the app's
// sticky `_server_confirmed` (a current server revision applied once) and its live
// `_server_current` (the latest items snapshot from the server, not the cache: it drops when
// the SDK notices a dead stream and rises with the catch-up; absent on an app build before
// 2026-09-26, then the confirmation alone decides)
function _corpus_current(w) {
  return !!w._server_confirmed && (w._server_current ?? true)
}

// the RESUME HOLD (2026-09-26; server-confirmed release 2026-12-15): a gap longer than
// RESUME_GAP_MS between OBSERVATIONS (the sweep's tick, and every turn of an order save task)
// means the page was frozen or the device asleep, and its copies may be missing what other tabs
// wrote meanwhile until the SDK notices the dead stream and catches up (seconds to a minute);
// the housekeeping writers wait up to RESUME_HOLD_MS from the observation that saw the gap. A
// throttled hidden page observes at least every 80 s: Chrome runs its chained timers at one
// wake-up a minute, a timer up to a minute after it is due, and the sweep's tick is due within
// 20 s (see _sweep_delay; until 2026-10-23 its chain slipped to every 120 s there, and every
// tick re-armed this hold, so a long-hidden page never swept and a return waited up to two
// minutes more); a starved page (Chrome's 1% CPU budget for a hidden page's timers, used up)
// earns a harmless hold. both writers observe (review 0: the order save's one-second task could
// wake before the sweep after a second suspension and see an expired hold), so the gap threshold
// sits under the hold's span and over the sweep's period. returns the hold's end.
//
// EARLY RELEASE (2026-12-15; shared windows enabled 2026-12-18): the hold can end before
// RESUME_HOLD_MS. Three stages are told apart after the gap was seen; a timely positive check can
// end the hold while application is still under way, since every writer separately checks
// `_corpus_current(window)` on each turn:
// 1. Server RESPONSE: at the observation that starts a hold (`_held()`), `hold_id` increments and
//    `window._server_check()` (mind.page `src/page_lifecycle.ts` `createServerCheck`, wired in
//    `src/routes/index.svelte`) verifies via `navigator.locks.query()` within `0 <= age < 1 s`
//    (plus a 1 s timer for no answer) that this window holds its revision-tagged `mindpage-tab:`
//    lock and every other held or pending `mindpage-tab:` window in the same browser carries the
//    same revision (`mindpage-tab:r2:`), and only then issues an unwrapped
//    `rawGetDocFromServer(doc(collection(db, 'items')))`. Each call allocates a fresh random id in
//    `items` without writing; a new target starts `current = false` (`fromCache = true`), no local
//    write, local delete, write ack, or rejected write can make it current, `getDocFromServer`
//    rejects any cached snapshot, and the check fails closed unless `snap.exists() === false`
//    (`fromCache === false`, after Listen `CURRENT` at a stream-wide consistent snapshot).
// 2. DELIVERY to this window: only after that missing-document response resolves does
//    `_server_check` register a waiter on the app's one permanent `onSnapshotsInSync` listener,
//    which fires after the items listener's callback for any changes in the same snapshot batch,
//    and then takes a second fresh peer-revision lock sample (`0 <= age < 1 s`). In a shared
//    browser, early release rests on the app's carried `@firebase/firestore` patch
//    (`vendor/firebase-firestore-4.17.1.patch`): watch-bounded `collectionGroupReadTime` plus
//    `View.isSynced` in the primary's no-snapshot `current` fallback. In the three late cases of
//    the round-11 limbo sequence, `_server_check` itself still answers `true`; what stays down
//    until the original holder finishes its lookup is the account's live signal
//    (`window._server_current`), which writers check on every turn via `_corpus_current(window)`.
// 3. APPLICATION of received changes: when `_server_check` resolves, `_held()` observes the clock
//    FIRST (a gap seen there starts a new hold, bumps `hold_id`, and voids this answer), then
//    requires `ok === true`, matching newest `hold_id`, the hold still active, and
//    `0 <= answered - asked_at <= HOLD_ANSWER_MS` (5 s; backwards clock rejected; late answer
//    retries up to `HOLD_ASKS` = 3 questions per hold). Release sets `hold_until = answered` (seen
//    by `_held`, `_talk_alt_held`, `_sweep_delay`) and kicks `_start_sweep()`. The callback's
//    `try/catch` keeps a vanished item (or error before updating `hold_until`) from breaking
//    anything; it cannot undo a release if logging or `_start_sweep()` throws after `hold_until`
//    is written. Every writer still checks `_corpus_current(window)` at each turn: the items
//    listener runs before `onSnapshotsInSync` for receipts delivered in the same batch and
//    synchronously drops `window._server_current = false` (raising it once its ordered application
//    lease seals), keeping writers deferred while a received catch-up snapshot decrypts/applies.
// ACCEPTED LIMITS (owner's two decisions of 2026-12-18; this is not a guarantee against a wrong
// early end):
// - Shared-window early release depends on the carried `@firebase/firestore` patch; dropping the
//   carry must also revert shared-window early release and remove the `mindpage-tab:r2:` prefix.
// - Peer lock samples see `mindpage-tab:` markers at two moments within one Web Locks scope (with
//   an older build's window open, new windows wait the two minutes: a missed early end). They do
//   not say which client answered the probe, do not follow which window holds the connection, and
//   do not see a window that opens and closes between samples or a client without a marker.
// - Five residual multi-tab SDK ways are accepted (two from `resume_hold` round 12 and three from
//   `wake_small` round 1): (1) LRU-collected deletion while a secondary's storage events are
//   paused; (2) rejected local write after a secondary pulled the local overlay; (3) a returning
//   holder reacquiring an expired lease on a Watch snapshot and skipping an already-stored
//   renewal; (4) a replacement holder resuming after a Bloom/membership removal and forgetting
//   the previous holder's unfinished deletion lookup; (5) a successful write under the same
//   overlay pull when Watch delivers a newer revision before the write acknowledgement. In the
//   reviewer's round-2 runs all five views stayed stale through 128 simulated seconds on the
//   first carry; early release can let an eligible writer act on that stale view sooner.
// - Inherited and unchanged: the gap itself is detected by the wall clock (`Date.now()`), and at
//   the fixed `RESUME_HOLD_MS` (2 min) limit the writers proceed as before even if no answer came
//   (logging one numeric warning via `_todoer.warn` if a visible window asked and ran the full 2 min).
const RESUME_GAP_MS = 90 * 1000
const RESUME_HOLD_MS = 2 * 60 * 1000
const HOLD_ANSWER_MS = 5 * 1000
const HOLD_ASKS = 3
function _resume_hold({ last_tick, now, hold_until }) {
  if (last_tick != null && now - last_tick > RESUME_GAP_MS) return now + RESUME_HOLD_MS
  return hold_until ?? 0
}
// whether the writers are held now: ONE observation of the clock (see _resume_hold), by
// whichever writer runs first after a gap; a hold it starts is told on the console, the gap seen
// and the hold's end, so that a needless hold shows in a report, and asks `window._server_check`
// so the hold can end early on a timely positive answer (which does not by itself say that the
// page's data is complete)
function _held() {
  const now = Date.now()
  const { last_tick, hold_until = 0 } = _todoer.store
  const until = _resume_hold({ last_tick, now, hold_until })
  _todoer.store.hold_until = until
  _todoer.store.last_tick = now
  const started = last_tick != null && now - last_tick > RESUME_GAP_MS
  if (started) {
    console.info(`todoer: writers held until ${new Date(until).toLocaleTimeString()}, after a gap of ${Math.round((now - last_tick) / 1000)} s`)
    const hold_id = (_todoer.store.hold_id ?? 0) + 1
    _todoer.store.hold_id = hold_id
    const diag = { until, asks: 0, last_ms: null }
    _todoer.store.hold_diag = diag
    const ask = (asked_at, attempt) => {
      const check = typeof window != 'undefined' ? window._server_check : null
      if (typeof check != 'function') return
      try {
        const p = check.call(window)
        if (!p || typeof p.then != 'function') return
        diag.asks++
        p.then(
          ok => {
            try {
              const still_held = _held()
              if (_todoer.store.hold_id !== hold_id || !still_held) return
              const answered = _todoer.store.last_tick
              const elapsed = answered - asked_at
              if (answered >= now) diag.last_ms = answered - now
              if (ok !== true) return
              if (!(elapsed >= 0)) return
              if (elapsed > HOLD_ANSWER_MS) {
                if (attempt < HOLD_ASKS) ask(answered, attempt + 1)
                return
              }
              _todoer.store.hold_until = answered
              _todoer.store.hold_diag = null
              const waited = Math.max(0, answered - now) / 1000
              console.info(`todoer: writers released after ${waited.toFixed(1)} s, the server answered`)
              _start_sweep()
            } catch {}
          },
          () => {}
        )
      } catch {}
    }
    ask(now, 1)
  } else {
    const diag = _todoer.store.hold_diag
    if (diag && now >= diag.until) {
      _todoer.store.hold_diag = null
      if (diag.asks > 0 && typeof document != 'undefined' && document.visibilityState == 'visible') {
        const answer = diag.last_ms == null ? 'no answer' : `last answer ${(diag.last_ms / 1000).toFixed(1)} s`
        const line = `todoer: writers hold ran full ${Math.round(RESUME_HOLD_MS / 1000)} s (${diag.asks} ${diag.asks == 1 ? 'ask' : 'asks'}, ${answer})`
        try {
          if (typeof _todoer.warn == 'function') _todoer.warn(line)
          else console.warn(line)
        } catch {}
      }
    }
  }
  return now < until
}

// a long press on a touch screen should start the delayed drag (Sortable's delayOnTouchOnly),
// but on the owner's touch-screen laptop under Chrome it opened the context menu instead (Chrome
// opens it on a long press; the rows' -webkit-touch-callout CSS quiets only iOS, and Sortable
// 1.15 prevents no context menu of its own). So the list prevents the context menu after a press
// that came from touch, and keeps every other one (a mouse right-click, a keyboard menu, a pen).
// Where the contextmenu event carries the gesture's pointer type (Chromium: '' for a keyboard
// menu) that decides; elsewhere the last press's origin does, recorded by pointerdown (or by
// touchstart where pointer events are absent, never overriding a pointer classification) and
// cleared by a keydown (a keyboard menu request) or a mousedown, which a touch's compatibility
// mouse events send too, so that fallback is best effort; Chromium's own-event path is unaffected
function _suppress_touch_context_menu(list) {
  let touch = false // the last press came from touch (the fallback classification)
  let pointer = false // pointer events classify presses here (touchstart must not override)
  list.addEventListener(
    'pointerdown',
    e => {
      pointer = true
      touch = e.pointerType == 'touch'
    },
    true
  )
  list.addEventListener('touchstart', () => (touch = pointer ? touch : true), { capture: true, passive: true })
  list.addEventListener('keydown', () => (touch = false), true)
  list.addEventListener('mousedown', e => (touch = e.pointerType == 'touch' ? touch : false), true)
  list.addEventListener('contextmenu', e => {
    const type = typeof e.pointerType == 'string' ? e.pointerType : null
    if (type !== null ? type == 'touch' : touch) e.preventDefault()
  })
}

// a quick sideways touch grabs its row at once (2026-09-12). The delayed touch drag (Sortable's
// delay with delayOnTouchOnly) exists so that a touch moving up or down scrolls the page instead
// of grabbing a row, but the page never pans sideways, so a touch that moves mostly sideways
// before its row is chosen (the delay pending, or cancelled by Sortable on a jitter) can only
// mean a drag: the list presses the row again without the delay, at the touch's position. The
// touch is followed through pointer events (a browser withholds touchmove events inside its tap
// slop, Chromium among them, but streams pointermove events from the start; a browser without
// pointer events keeps the delayed drag only): pointerdown records the primary touch, pointermove
// classifies it once it has moved HGRAB_RADIUS px on either axis (mostly sideways by HGRAB_RATIO:
// grab; otherwise left alone for the rest of that touch, the browser's scroll included), and
// pointerup or pointercancel (the browser took the touch for a scroll) ends it. The list's
// touch-action (pan-y pinch-zoom, todoer-widget.html) keeps the browser from taking a touch that crosses
// its slop mostly sideways, and from the grab on the list prevents that touch's cancelable
// touchmove events (the first one past the slop is the browser's last chance to start a scroll,
// before Sortable's own prevention takes over with the drag). A second finger on this list, a
// row already chosen (the delay ended), or a touch that pressed no row of this list grab
// nothing (a second finger elsewhere is not seen here). The press
// again goes through Sortable 1.15's press path by its private names (_disableDelayedDrag and
// _onDrop release the pending press without events, _onTapStart with delay 0 presses at the
// touch's position); a Sortable without them keeps the delayed drag only
const HGRAB_RADIUS = 10 // px moved on either axis before a pending touch press is classified
const HGRAB_RATIO = 2 // the sideways move must be at least this multiple of the vertical one

// classifies a touch that moved (dx, dy) since its press: true (mostly sideways: grab), false
// (leave to the browser and Sortable), null (not moved HGRAB_RADIUS px yet)
function _sideways(dx, dy) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < HGRAB_RADIUS) return null
  return Math.abs(dx) >= HGRAB_RATIO * Math.abs(dy)
}

function _grab_on_sideways_touch(list, w = typeof _touch_watch == 'function' ? _touch_watch() : null) {
  if (typeof PointerEvent == 'undefined') return // the delayed drag only
  let press = null // the primary touch pressed on the list, until classified or ended
  let grabbed = 0 // watch generation that grabbed a row (0 = none): moves are the drag's, never a scroll
  let edge_yield = 0 // watch generation yielded to an edge swipe (0 = none): kept apart from ended()
  const ended = () => ((press = null), (grabbed = 0))
  const released = e => {
    if (e?.pointerType && e.pointerType != 'touch') return
    ended()
    edge_yield = 0
  }
  const has_chosen_row = () => {
    const sortable = list.sortable
    if (!sortable || typeof Sortable == 'undefined') return false
    if (Sortable?.active === sortable) return true
    const cls = sortable.options?.chosenClass
    const row = Sortable?.dragged
    return !!(cls && row?.parentNode === list && row.classList?.contains?.(cls))
  }
  // called once by the app's shell swipe controller on a trusted single-finger edge touchstart
  // before arming: yields only the quick sideways grab while leaving Sortable's delayed drag intact
  list._todoer_yield_edge = () => {
    const gen = w?.gen ?? 1
    if ((grabbed && !w?.disarmed && grabbed === gen) || has_chosen_row()) return false
    press = null
    grabbed = 0
    edge_yield = gen
    return true
  }
  list.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType != 'touch') return
      if (e.isPrimary === false || w?.disarmed) return ended() // a second finger or disarmed sequence: clear both flags
      const gen = w?.gen ?? 1
      if (edge_yield) {
        if (edge_yield === gen) return ended()
        edge_yield = 0
      }
      grabbed = 0
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, target: e.target, gen }
    },
    true
  )
  list.addEventListener(
    'pointermove',
    e => {
      if (!press || e.pointerId != press.id) return
      if (w?.disarmed || press.gen !== (w?.gen ?? 1)) return ended()
      const sideways = _sideways(e.clientX - press.x, e.clientY - press.y)
      if (sideways === null) return
      const { target, x: pressX } = press
      press = null // classified either way
      const sortable = list.sortable
      const row = Sortable.dragged // the row of the pending (or cancelled) press, if any
      if (!sideways || !sortable || row?.parentNode !== list) return
      if (row.classList.contains(sortable.options.chosenClass)) return // the delay ended
      if (!['_disableDelayedDrag', '_onDrop', '_onTapStart'].every(name => typeof sortable[name] == 'function')) return
      grabbed = w?.gen ?? 1
      sortable._disableDelayedDrag() // Sortable's own move handler may have done this already
      sortable._onDrop() // no event: the pending press is released without unchoose or end
      const delay = sortable.option('delay')
      sortable.option('delay', 0)
      try {
        const { clientX, clientY } = e
        sortable._onTapStart({ type: 'pointerdown', pointerType: 'touch', button: 0, cancelable: true, target, clientX, clientY, pressX })
      } finally {
        sortable.option('delay', delay)
      }
      // the release above dispatched no unchoose: a second press that did not take (a row still
      // animating) leaves the renders deferred for the first press (see __render) to run here
      if (!Sortable.dragged) {
        grabbed = 0
        list._todoer_touch_press = false
        _run_deferred_renders()
      }
    },
    true
  )
  list.addEventListener('pointerup', released, true)
  list.addEventListener('pointercancel', released, true)
  list.addEventListener('touchend', released, { capture: true, passive: true })
  list.addEventListener('touchcancel', released, { capture: true, passive: true })
  list.addEventListener(
    'touchmove',
    e => {
      if (grabbed && (w?.disarmed || grabbed !== (w?.gen ?? 1))) grabbed = 0
      if (grabbed && e.cancelable) e.preventDefault()
    },
    { capture: true, passive: false }
  )
}

// synchronously cancels an active or pending todo touch press/drag on its source Sortable
// without notifying unrelated listeners, leaving mouse, pen, and unrelated Sortables alone.
// Pinned to Sortable 1.15.0 (third private method `_onDragOver` explicitly allowed for this
// pinned version alongside `_disableDelayedDrag` and `_onDrop`): fallback mode sets module-private
// `ignoreNextClick` on `_onDragStart` and clears it only on `_onDragOver` (before checking
// `disabled`) or a document click, never in `_onDrop`/`_nulling`
function _cancel_todo_drag() {
  if (typeof Sortable == 'undefined' || !Sortable) return false
  const sortable = Sortable.active || Sortable.dragged?.parentNode?.sortable
  if (!sortable || !sortable.el?._todoer_touch_press) return false
  if (!['_disableDelayedDrag', '_onDrop'].every(name => typeof sortable[name] == 'function')) return false
  const el = sortable.el
  const ev = new Event('touchcancel')
  sortable._disableDelayedDrag()
  try {
    if (Sortable.dragged && typeof sortable._onDragOver == 'function' && typeof sortable.option == 'function') {
      const disabled = sortable.option('disabled')
      sortable.option('disabled', true)
      try {
        sortable._onDragOver({ target: el })
      } finally {
        sortable.option('disabled', disabled)
      }
    }
  } catch {
    // a preloaded Sortable's _onDragOver throw must never prevent cancellation
  } finally {
    el._todoer_abort_ev = ev
    try {
      sortable._onDrop(ev)
    } finally {
      delete el._todoer_abort_ev
      el._todoer_touch_press = false
    }
  }
  return true
}

// one passive capture watch per window (independent of the Body-only reader watch): disarms todo
// drags on any overlapping multi-touch sequence (touchstart with >=2 touches anywhere or nonprimary
// touch pointerdown), cancels the owning todo touch press synchronously, and rearms on the next
// fresh primary/single down or interruption
function _touch_watch() {
  const win = typeof window != 'undefined' ? window : null
  if (!win) return { disarmed: false, gen: 1, saw_widget: false, suppress_mouse: false, cancel: _cancel_todo_drag }
  let w = win._todoer_touch_watch
  if (w) {
    w.cancel = _cancel_todo_drag
    return w
  }
  w = win._todoer_touch_watch = {
    disarmed: false,
    gen: 1,
    saw_widget: false,
    suppress_mouse: false,
    cancel: _cancel_todo_drag,
  }
  if (typeof win.addEventListener != 'function') return w
  const in_widget = t => {
    const el = t && typeof t.closest == 'function' ? t : t?.parentElement
    return !!el?.closest?.('.todoer-widget')
  }
  const touch_in_widget = e => {
    if (in_widget(e.target)) return true
    const list = e.touches
    if (list) for (let i = 0; i < list.length; i++) if (in_widget(list[i]?.target)) return true
    return false
  }
  const disarm = from_widget => {
    // capture whether a todo press is active BEFORE teardown clears it or detaches a row
    const had_press =
      typeof Sortable != 'undefined' &&
      !!(Sortable?.active || Sortable?.dragged?.parentNode?.sortable)?.el?._todoer_touch_press
    w.disarmed = true
    w.gen++
    if (from_widget || had_press) w.suppress_mouse = true
    if (w.cancel()) w.suppress_mouse = true
  }
  const reset = () => {
    w.disarmed = false
    w.saw_widget = false
    w.suppress_mouse = false
    w.gen++
  }
  const pc = { capture: true, passive: true }
  win.addEventListener(
    'touchstart',
    e => {
      const n = e.touches?.length ?? 0
      if (n >= 2) disarm(touch_in_widget(e))
      else if (n === 1) {
        w.disarmed = false
        w.suppress_mouse = false
        w.saw_widget = touch_in_widget(e)
      }
    },
    pc
  )
  win.addEventListener(
    'pointerdown',
    e => {
      if (e.pointerType != 'touch') {
        w.suppress_mouse = false
        w.saw_widget = false
        return
      }
      if (e.isPrimary === false) {
        disarm(w.saw_widget || in_widget(e.target))
        return
      }
      w.disarmed = false
      w.suppress_mouse = false
      w.saw_widget = in_widget(e.target)
    },
    pc
  )
  const suppressMouse = e => {
    if (!w.suppress_mouse || e.isTrusted === false) return
    if (e.type == 'click' && e.detail === 0) return
    e.preventDefault()
    e.stopPropagation()
    e.stopImmediatePropagation?.()
    if (e.type == 'click') w.suppress_mouse = false
  }
  win.addEventListener('mousedown', suppressMouse, true)
  win.addEventListener('click', suppressMouse, true)
  win.addEventListener('blur', e => { if (e.target === win) reset() }, pc)
  win.addEventListener('pagehide', reset, pc)
  if (typeof document != 'undefined' && typeof document.addEventListener == 'function') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') reset() }, pc)
  }
  return w
}

// the todo line of a snippet, trimmed of whitespace and the truncation ellipsis: the first line
// when the snippet starts with the complete tag (a suffix snippet; its later text may end in
// another tag, which decides nothing: the first tag does, as for the extractor and the marker
// writer), the last line otherwise (a prefix snippet ends at the tag); what a row click selects
// in the item (the line is raw bytes there, the snippet need not be)
function _todo_line(snippet) {
  const lines = snippet.split('\n')
  const line = _todo_offset(snippet) === 0 ? lines[0] : lines[lines.length - 1]
  return line.replace(/^[\s…]+|[\s…]+$/g, '')
}

// extract todo snippet from item; `cut`, when given, receives the text that a truncation
// left out (`tail` behind a suffix snippet, `head` before a prefix one), for the row's tooltip
function _extract_todo_snippet(item, cut = {}, raw = undefined, pos = null) {
  // read text and determine todo tag positions (the mode is decided on the text as read, as
  // the marker writer decides it; the bridge's _log block is dropped from the chosen slice)
  let text = raw !== undefined ? raw : item.read()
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
  if (pos) {
    pos.todo_offset = todo_offset
    pos.use_suffix = use_suffix
  }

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

// whether the reader is scrolling the page: a finger is down (forgotten 10 s after its last
// touch event, should its end never arrive), or the body moved within the last 150 ms (a finger's
// momentum and a wheel keep it moving after the input). the first call starts the watch, so a
// touch that began before it is not seen. the numbers are provisional
function _reader_scrolling() {
  let r = window._todoer_reader
  if (!r) {
    // (outside a browser, as in the vault's reader of todo lists, there is no scrolling to watch)
    if (typeof window.addEventListener != 'function' || typeof document.addEventListener != 'function') return false
    r = window._todoer_reader = { touches: 0, touched: 0, moved: 0, timer: null, held: new Set() }
    const opts = { capture: true, passive: true }
    const touch = e => ((r.touches = e.touches?.length ?? 0), (r.touched = Date.now()))
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) window.addEventListener(type, touch, opts)
    document.addEventListener('scroll', e => e.target === document.body && (r.moved = Date.now()), opts)
  }
  const now = Date.now()
  return (r.touches > 0 && now - r.touched < 10000) || now - r.moved < 150
}

// holds a rebuilt list's box at the height it had before the rebuild (`height`, its computed
// value) while scrolling is detected, so that this rebuild does not change the widget's outer
// height under a moving finger. the rows are rebuilt at once while the outer height waits
// through a temporary attribute and CSS variable (todoer-widget.html), leaving inline height
// and overflow untouched for the app's cache and custom styles. once scrolling has rested
// (checked every 100 ms) every held box is released, and for a list still wholly above the
// reader in a shown single column any remaining bottom-edge movement of at least 1 CSS px is
// requested of the scroll (subject to scroll limits and later app scrolls)
function _hold_height(widget, height) {
  const r = window._todoer_reader
  widget._heightHeld = true
  widget.setAttribute('data-height-held', '')
  widget.style.setProperty('--todoer-held-height', height)
  r.held.add(widget)
  r.timer ??= setInterval(() => {
    if (_reader_scrolling()) return
    clearInterval(r.timer)
    r.timer = null
    for (const w of r.held) {
      const shown = w.closest('.column:not(.hidden):not(.multi-column)') && !w.closest('.super-container.hidden')
      const bottom = shown ? w.getBoundingClientRect().bottom : undefined
      delete w._heightHeld
      w.removeAttribute('data-height-held')
      w.style.removeProperty('--todoer-held-height')
      if (bottom <= 0) {
        const moved = w.getBoundingClientRect().bottom - bottom
        if (Math.abs(moved) >= 1) document.body.scrollTop += moved
      }
    }
    r.held.clear()
  }, 100)
}

// runs the renders deferred by a drag or a pending press (see __render), each widget's with
// the item it was asked for; called at the release (onUnchoose) and after a failed re-press
function _run_deferred_renders() {
  document.querySelectorAll('.todoer-widget').forEach(w => {
    const item = w._renderPendingDragging
    if (!item) return
    delete w._renderPendingDragging
    setTimeout(() => {
      try {
        __render(w, item)
      } catch (e) {
        if (typeof window != 'undefined') window._todoer_after_render?.(w, null)
        throw e
      }
    })
  })
}

// render widget in item
function _render_todoer_widget(widget, item = _this) {
  if (window.Sortable) return __render(widget, item)
  const url = 'https://cdn.jsdelivr.net/npm/sortablejs@1.15.0/Sortable.min.js'
  return (_todoer.store.loading ??= _load(url)).then(() => {
    if (!window.Sortable) fatal('failed to load sortable')
    delete _todoer.store.loading
    return __render(widget, item)
  })
}

// create pinned item w/ widget
function create_pinned_item() {
  const item = _create()
  item.write_lines(
    `#_pin `,
    `\<<todoer_widget()>>`,
    `\<<todoer_widget({delegated: true})>>`, // the delegated list (design 2.2), below the main one
    `#_todoer`
  )
}

// => /todo [text]
// create `#todo` item w/ `text`
function _on_command_todo(text) {
  // log if logger exists
  // if (_exists('#logger'))
  //   MindBox.create('/log todo ' + text)
  return { text: '#todo ' + text, edit: false }
}

// detect any changes to todo items & re-render widgets as needed; a text change of any item is
// compared for a bridge reply first (a vault or task chat's new agent turn, _notify_reply: a
// remote one may notify, a local one moves the baseline) and for an unseen item write stamp in
// `#todoer`'s own store (when the item arrived or updated after its stamp)
function _on_item_change(id, label, prev_label, deleted, remote, dependency) {
  const registered = !deleted && id != null && id == _todoer?.id && typeof _badge_register == 'function' && _badge_register()
  if (dependency) return // ignore dependency changes
  if (deleted) {
    if (typeof _arrival_forget == 'function') _arrival_forget(id)
  } else if (typeof _arrival_held == 'function') {
    const arrival_item = _item(id, { silent: true })
    if (arrival_item) _arrival_held(arrival_item, remote)
  }
  if (!registered) _badge_schedule()
  if (typeof _clear_line_light == 'function' && window._todoer_windows?.light?.id == id) _clear_line_light()
  const item = _item(id, { silent: true }) // can be null if item deleted
  if (item) {
    _notify_reply(item, remote)
    if (!deleted) {
      const key = item.saved_id ?? item.id
      const wrote = _item_writes()
      const entry = wrote && Object.prototype.hasOwnProperty.call(wrote, key) ? wrote[key] : null
      if (entry && _todoer.store.item_seen?.[key] !== entry.at) _notify_item(key, item)
    }
  }
  // item must exist and be tagged with #todo (to be added or updated)
  // OR it must listed in a widget on a dependent (to be removed)
  const is_todo_item = item?.tags.includes('#todo')
  const waits = !!item && !is_todo_item && !!_waits(item) // a row that is not a todo (to be added)
  each(_this.dependents, dep => {
    const item = _item(dep)
    if (is_todo_item || waits || _listed(item, id) || _held_listed(item, id)) {
      item.elem?.querySelectorAll('.todoer-widget').forEach(widget => {
        _render_todoer_widget(widget, item)
      })
    }
  })
  // reconcile the strip on every item change (a remote rename leaving the box naming nobody,
  // another item taking the selected label and making it ambiguous, or an off-list todo's edit):
  // __bin_buttons compares `drawn` and writes nothing when the displayed buttons did not change
  if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
  if (typeof _sync_item_meta == 'function') _sync_item_meta()
}

// whether any widget of a pinned item lists the todo (membership is tracked per widget)
function _listed(pinned, id) {
  return Object.values(pinned.store._todoer?.items ?? {}).some(set => set.has(id))
}

// whether any widget of a pinned item counts the item as held behind do-not-disturb
function _held_listed(pinned, id) {
  return Object.values(pinned.store._todoer?.held ?? {}).some(set => set.has(id))
}

// detect any changes to global stores: todoer's own store carries agent item write stamps
// (`_agent.wrote`), checked before everything else; on todo items, a ringing bell unsnoozes a
// snoozed todo first (primary tab, sweep rules), then the desktop notification of a projection
// change (independent of any widget on the page; a project's bound children follow its
// projection, so they are compared too), then the widgets' re-render. The vault item's store is
// the one other store the rows read (the bridge's listing, for a marker's review link): a change
// of what they read of it renders every mounted widget again
function _on_global_store_change(id, remote) {
  const arrival_item = typeof _arrival_retire == 'function' ? _item(id, { silent: true }) : null
  if (arrival_item && (_task_state(arrival_item) || arrival_item._global_store?._todoer != null)) _arrival_retire(id)
  _badge_schedule()
  if (id != null && id == _todoer.id) {
    _notify_items()
    if (_dnd_on()) return _rerender_todoer_widgets()
  }
  const item = _item(id, { silent: true }) // can be null if item deleted
  if (_listing_changed(item)) return _rerender_todoer_widgets()
  if (!item?.tags.includes('#todo')) {
    // a row that is not a todo follows its item's store: a clear made here or on another device;
    // any other store change still reconciles the strip (a no-op when `drawn` is unchanged)
    if (item && (_waits(item) || (_todoer.dependents ?? []).some(dep => _listed(_item(dep), id) || _held_listed(_item(dep), id)))) _rerender_todoer_widgets()
    else if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
    return
  }
  _unsnooze_for_bell(item)
  _notify_change(item)
  _notify_children(item)
  _on_item_change(id)
}

// whether a store change of the #vault item changed what the rows' marker links read of the
// bridge's listing (_review_anchor_builder): the vault root, or the SET of worktree names it
// lists. A marker is linked only for a listed worktree, and the bridge publishes its listing
// AFTER the todo's own text and projection (a retry or a reconnect can delay it further), so
// without this a row already on the page kept a plain marker until its todo changed again, and
// kept a link after its worktree was delisted. A run's log, a status and the listing's
// timestamps change neither, so those deliveries render nothing. The last value seen is this
// tab's (the #todoer item's per-tab store); the first delivery of a session renders once
function _listing_changed(item) {
  if (!item || item.id != _item('#vault', { silent: true })?.id) return false
  const bridge = item._global_store?._bridge
  const seen = JSON.stringify([bridge?.root ?? null, Object.keys(bridge?.worktrees ?? {}).sort()])
  if (seen == _todoer.store.listing) return false
  _todoer.store.listing = seen
  return true
}

// this window's query target (index.svelte: first term naming a unique label other than the log
// tag, or any id: term; a / command targets nothing). With no query argument while the box holds
// an unapplied typing draft (_mindboxDebounced), parses window._mindboxApplied when it is a
// string (an app without it falls back to the box's text while debounced); otherwise (and for an
// explicit query string `text`), parses the query directly (case-sensitive id: lookup per _item;
// when a query names several targets at once, picks the listing or the first resolving id:;
// compound queries also count for marks and keys when unlinked)
function _window_target(text = undefined) {
  const q =
    text !== undefined
      ? text
      : typeof window != 'undefined' && window._mindboxDebounced && typeof window._mindboxApplied == 'string'
        ? window._mindboxApplied
        : typeof MindBox != 'undefined'
          ? MindBox.get?.()
          : ''
  if (typeof q != 'string' || q.startsWith('/')) return null
  const terms = typeof window != 'undefined' && typeof window._mindboxTerms == 'function'
    ? window._mindboxTerms(q)
    : q.trim().split(/\s+/).filter(Boolean)
  const listed = terms[0]?.startsWith('#') && terms[0].toLowerCase() != '#log' ? _item(terms[0], { silent: true }) : null
  if (listed) return listed
  for (const t of terms) if (t.toLowerCase().startsWith('id:')) { const it = _item('id:' + t.slice(3), { silent: true }); if (it) return it }
  return null
}

// this window's selected item: own target where it has one, else while linked (or during an
// active row handoff) the optimistic row or the current linked partner's reported saved target
// (where this window has a mounted row for it, unless `mounted` is false)
function _selected_item(text = undefined, { mounted = true } = {}) {
  const own = _window_target(text)
  if (own) return own
  const windows = typeof window != 'undefined' ? window._todoer_windows : null
  if (!windows) return null
  const pending = windows.pending
  const optimistic = (pending?.kind == 'ask' && pending.fallback === true) || (pending?.kind == 'save' && pending.ask)
  const partner = typeof _send_partner == 'function' ? _send_partner() : null
  const pt = partner ? windows.peers?.get(partner)?.target : null
  const id = optimistic ? windows.shown : typeof pt == 'string' ? pt : null
  if (!id) return null
  const item = _item(id, { silent: true })
  return item && (!mounted || (typeof _bin_row == 'function' && _bin_row(item))) ? item : null
}

// moves .selected (and .other where the marked item is not this window's own target) across
// mounted widgets without rebuilding lists; hidden/cached widgets hold none
function _sync_marks(item = _selected_item(undefined, { mounted: false }), other = null) {
  const id = item?.id ?? null
  const is_other = !!(id && (other ?? _window_target()?.id != id))
  const mounted = typeof _mounted_lists == 'function' ? new Set(_mounted_lists()) : null
  const set = (el, cls, on) => (el.classList?.toggle ? el.classList.toggle(cls, on) : el.classList?.[on ? 'add' : 'remove']?.(cls))
  document.querySelectorAll('.todoer-widget').forEach(w => {
    const on = !mounted || mounted.has(w)
    w.querySelectorAll('.list-item-container').forEach(r => {
      const hit = !!(on && id && r.getAttribute('data-id') == id)
      set(r, 'selected', hit)
      set(r, 'other', hit && is_other)
    })
  })
  if (typeof _sync_item_meta == 'function') _sync_item_meta(item, is_other)
}

// publish the selected delegated todo's status line, the targeted snoozed todo's time-left mark,
// and/or the targeted todo's score above its item (or clear it); scans all mounted delegated
// widgets so two delegated lists on a page never fight over the one map, keeps scores local to
// this window's own target, and caches the last target scan so unrelated updates do not reread
// an unchanged item
function _sync_item_meta(item = _selected_item(undefined, { mounted: false }), other = null) {
  if (typeof window == 'undefined' || typeof window._set_item_meta != 'function') return
  const id = item?.id ?? null
  if (!id) return void window._set_item_meta(null)
  const is_other = !!(other ?? (typeof _window_target == 'function' && _window_target()?.id != id))
  const listed = (typeof _mounted_lists == 'function' ? _mounted_lists() : []).some(w => w._delegated && w._meta?.has(id))
  const eligible = !!item.tags_visible?.includes('#todo') && !item.tags?.includes('#menu')
  const has_dec_tag = !!item.tags_visible?.includes('#decision')
  const cached = window._todoer_meta_cache
  const can_cache = typeof item.text == 'string'
  const read_once = need_snippet => {
    if (
      can_cache &&
      cached &&
      cached.id === id &&
      cached.text === item.text &&
      cached.hash === item.hash &&
      cached.has_dec_tag === has_dec_tag &&
      (!need_snippet || cached.snippet !== undefined)
    ) {
      return cached
    }
    const raw = typeof item.read == 'function' ? item.read() : item.text
    const score = typeof _parse_score == 'function' ? _parse_score(raw) : null
    const decision = typeof _parse_decision == 'function' ? _parse_decision(item, raw, score) : null
    const snippet =
      need_snippet && typeof _extract_todo_snippet == 'function'
        ? (_extract_todo_snippet(item, {}, raw) || '')
        : undefined
    const entry = { id, text: item.text, hash: item.hash, has_dec_tag, score, decision, snippet }
    if (can_cache) window._todoer_meta_cache = entry
    return entry
  }
  if (listed) {
    const state = _task_state(item), now = Date.now(), wake = _wake_suffix(state?.wake, now)
    const base = _age(state?.updated, now) + _stats_suffix(state?.stats) + wake
    const info = !is_other && eligible && (typeof _parse_score == 'function' || typeof _parse_decision == 'function') ? read_once(false) : null
    const tag = info?.decision ? 'decision' : info?.score?.text
    const text = tag ? `${base} · ${tag}` : base
    // `wake: true` (a wake armed and no agent at work on the item) lets the app tint the line as the row's age mark is
    return void window._set_item_meta({ [id]: { text, title: text + '\n' + _age_title(state?.updated, state?.stats, state?.wake), ...(wake && !_busy(item, now, state) ? { wake: true } : {}) } })
  }
  if (is_other || !eligible) return void window._set_item_meta(null)
  const has_snooze = !!item._global_store?._todoer?.snoozed
  if (!has_snooze && !has_dec_tag && can_cache && !item.text.includes('\u200b')) {
    const nl = item.text.search(/[\r\n\u2028\u2029]/)
    const first = nl < 0 ? item.text : item.text.slice(0, nl)
    if (!/<!--|^\s*```/.test(first) && !/\dp/.test(first)) return void window._set_item_meta(null)
  }
  const info = read_once(true)
  const list = typeof _todo_list == 'function' ? _todo_list(item, info.snippet) : null
  if (!list) return void window._set_item_meta(null)
  const mark =
    list == 'snoozed' && typeof _snooze_mark == 'function'
      ? _snooze_mark(item._global_store?._todoer, Date.now())
      : null
  const badge = info.decision ? { text: 'decision', title: 'decision' } : info.score ? { text: info.score.text, title: `score: ${info.score.text}` } : null
  if (!mark && !badge) return void window._set_item_meta(null)
  if (mark) {
    const mark_text = mark.label ? 'someday' + mark.text.slice(SNOOZE_SOMEDAY_GLYPH.length) : mark.text
    const text = badge ? `${mark_text} · ${badge.text}` : mark_text
    const title = badge ? `${mark.title}\n${badge.title}` : mark.title
    // `wake: true` reuses the app's snooze-orange tint on `.item-meta`
    return void window._set_item_meta({ [id]: { text, title, wake: true } })
  }
  window._set_item_meta({ [id]: badge })
}

// detect query changes: update buttons, announce target (or none) to partner, and sync marks
// (index.svelte runs _on_search in a setTimeout reading live editorText: when a newer keystroke
// debounced the box before this callback ran, publish the page's applied target rather than the
// newer draft)
function _on_search(text) {
  const live = typeof window != 'undefined' && window._mindboxDebounced ? undefined : text
  const target_item = _window_target(live)
  const windows = typeof window != 'undefined' ? window._todoer_windows : null
  if (typeof _clear_line_light == 'function' && windows?.light && target_item?.id !== windows.light.id) _clear_line_light()
  if (typeof window != 'undefined') window._todoer_after_render?.()
  if (typeof _send_selected == 'function') _send_selected(target_item)
  if (windows) {
    if (target_item) windows.shown = null
    else if (!((windows.pending?.kind == 'ask' && windows.pending.fallback === true) || (windows.pending?.kind == 'save' && windows.pending.ask))) {
      const pt = typeof _send_partner == 'function' ? windows.peers.get(_send_partner())?.target : null
      windows.shown = typeof pt == 'string' ? pt : null
    }
  }
  const selected = _selected_item(live, { mounted: false })
  if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item(live)) // (a table loads this function alone)
  if (!selected && !document.querySelector('.todoer-widget .list-item-container.selected')) { if (typeof _sync_item_meta == 'function') _sync_item_meta(null); return }
  _sync_marks(selected, !target_item)
}

// THE BIN BUTTONS (the owner, 2026-11-24: "drag/drop is becoming a bottleneck"): one button per
// bin of the list that holds the row of the item the box names, in the bins' order and colours,
// and before them a bell where that row carries one. A press does what a drop of the row on
// that bin does (_bin_act); the bell's, what a click on the row's own bell does. They are handed
// to the key buttons' strip as a group at its left end (key_buttons.js, self.guest; the owner:
// "in the same bar on the left, spaced out from existing button groups as we already do between
// groups"). Without that item, or with one that takes no guests yet, they stand on a glass piece
// of their own at the page's lower left, in the strip's look (round 24 px buttons on the
// sparkle's dark grey, 16 px icons, a 44 px high piece of frosted glass with a 12 px corner).
// The names start with an underscore, and no comment here holds a hash word: the item's page
// draws its table of definitions from this file's comments (js_table), where a colour written
// with its hash sign is read as a tag that no item carries (seen on a test page, 2026-11-24)
// the bins of each list, in their order: shared by the widget's render (__render) and a selected
// todo whose list is not on the page (_todo_buttons), so the two cannot drift apart
const _LIST_BINS = { main: ['agent', 'done', 'snooze', 'cancel'], snoozed: ['agent', 'done', 'snooze', 'cancel'], delegated: ['agent', 'owner'] }

const _BIN_BUTTONS = [
  // the list's own bell (todoer-widget.html, mark.waits), filled, in the yellow the snooze bin had (the owner: "keep yellow for notifs, use orange for snooze")
  { name: 'bell', title: 'Clear the notification (b)', color: '#ff6', fill: true, box: 24, icon: 'M12 22c1.1 0 2-.9 2-2h-4c0 1.1.89 2 2 2zm6-6v-5c0-3.07-1.64-5.64-4.5-6.32V4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5v.68C7.63 5.36 6 7.92 6 11v5l-2 2v1h16v-1l-2-2z' },
  // the pusher's commit-history address for a selected saved item (a clock with an arrow turning back)
  { name: 'history', title: 'Open item history (h)', color: '#ccc', icon: 'M2.8 9.4a5.4 5.4 0 1 0 1.2-5.1L2.7 5.5M2.7 2.8v2.7h2.7M8 5v3.2l2.1 1.3' },
  { name: 'agent', title: 'Delegate to the agent (a)', color: '#6af', fill: true, icon: 'M8 0.5l1.9 5.6 5.6 1.9-5.6 1.9L8 15.5l-1.9-5.6L0.5 8l5.6-1.9zM12.4 0.6h1.2v1.8h1.8v1.2h-1.8v1.8h-1.2V3.6h-1.8V2.4h1.8z' }, // the vault item's sparkle, with a plus where the sparkle's count stands
  { name: 'done', title: 'Done (d)', color: '#6f6', icon: 'M3 8.5l3.5 3.5L13 4.5' }, // the key buttons' tick
  { name: 'snooze', title: 'Snooze (s)', color: '#fa4', icon: 'M8 2.6a5.4 5.4 0 1 0 0 10.8a5.4 5.4 0 1 0 0-10.8M8 5v3.2l2.1 1.3' },
  { name: 'cancel', title: 'Delete (x)', color: '#f66', icon: 'M3 4.6h10M6.4 4.6V3h3.2v1.6M4.4 4.6l.6 8.4h6l.6-8.4M6.8 7v3.6M9.2 7v3.6' },
  { name: 'owner', title: 'Take back from the agent (u)', color: '#ccc', icon: 'M6.2 3.4L3 6.6l3.2 3.2M3 6.6h6.2a3.4 3.4 0 0 1 0 6.8H7.4' },
  // voice (_voice_button): calls window._voice with the selected item's spoken canonical inert section
  { name: 'voice', title: 'Voice (v)', color: 'rgb(204, 204, 204)', optional: true, icon: 'M2.5 6.2H5l3.5-3v9.6L5 9.8H2.5zM10.8 5.6a3.4 3.4 0 0 1 0 4.8M12.7 3.8a6 6 0 0 1 0 8.4' },
  // voice chat (_talk_button): calls window._voice_talk (or window._name_item first on kind name)
  { name: 'talk', title: 'Voice chat (Shift+v)', color: 'rgb(204, 204, 204)', optional: true, icon: 'M6 3.1a2.1 2.1 0 1 0 0 4.2a2.1 2.1 0 1 0 0-4.2M2.2 13a3.8 3.8 0 0 1 7.6 0M11.2 4.2a3 3 0 0 1 0 4.2M13 2.6a5.6 5.6 0 0 1 0 7.4' },
  // do-not-disturb (_dnd_button): holds new waiting rows, due snoozes, agent hand-backs, and desktop
  // notifications; dim while off, orange (fa4) while on; shown on every non-fixed view whether or not a row is selected
  { name: 'dnd', title: 'Do not disturb (z)', color: 'rgba(255, 255, 255, 0.25)', optional: true, icon: 'M14 8.5A6 6 0 1 1 7.5 2a4.7 4.7 0 0 0 6.5 6.5z' },
  // the windows' link (_window_button): this window and another one of the app keep one selection; two panes,
  // lit whole in both linked windows and dim while unlinked.
  // Shown whether or not a row is selected, while another window is there or the link is on, before fixed-end buttons
  { name: 'window', title: 'Link with the other window (w)', color: 'rgba(255, 255, 255, 0.25)', icon: 'M1.5 3.5h5.5v9h-5.5zM9 3.5h5.5v9H9z' },
  // the row before and the row after the selected one, across the lists on the page (the keys k and j do the same):
  // handed last and marked `fixed` so they stay at the group's fixed end (right inline, left on a second row or own piece)
  { name: 'up', title: 'Previous row (k; Shift+k in other window)', color: '#fff', fixed: true, icon: 'M3.5 10l4.5-4.5 4.5 4.5' },
  { name: 'down', title: 'Next row (j; Shift+j in other window)', color: '#fff', fixed: true, icon: 'M3.5 6l4.5 4.5 4.5-4.5' },
]
const _BIN_BUTTONS_CSS = `
.todoer-bin-buttons { position: fixed; left: 0; bottom: 0; z-index: 88; display: flex; align-items: center; gap: 18px; box-sizing: border-box; height: 44px; margin: 0; padding: 0 14px; border-top: 1px solid rgba(255, 255, 255, 0.09); border-right: 1px solid rgba(255, 255, 255, 0.09); border-top-right-radius: 12px; background: rgba(17, 17, 17, 0.65); -webkit-backdrop-filter: blur(4px); backdrop-filter: blur(4px); box-shadow: 0 0 12px rgba(0, 0, 0, 1) }
.todoer-bin-buttons[hidden], .todoer-bin-buttons > button[hidden] { display: none }
.todoer-bin-buttons > button { flex: none; display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: #222; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.5); cursor: pointer; -webkit-tap-highlight-color: transparent }
.todoer-bin-buttons > button:focus { outline: none }
.todoer-bin-buttons > button:focus-visible { outline: 1px solid currentColor }
.todoer-bin-buttons > button:active { background: #555 }
.todoer-bin-buttons > button > svg { display: block; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; pointer-events: none }
.todoer-bin-buttons > button.fill > svg { fill: currentColor; stroke: none }
`

// draws the buttons for the item the box names (null: none of a row's; the windows' link has its
// button with or without a row, _window_button), from the first mounted list that
// holds its row (_bin_row): its bell, then that list's bins, in their order. A row that is not a
// todo's (a reply's) has its bell and none of the bins' buttons (_row_buttons)
function _bin_buttons(target) {
  try {
    if (typeof window != 'undefined') window._todoer_after_render?.()
    _row_keys()
    __bin_buttons(target)
  } catch (e) {
    console.error(`bin buttons: ${e}`) // a fault of these buttons must never stop a list's render
  }
}

// the surfaced bell count the strip last drew for `id`, or 0 where no count was drawn for it:
// read by both the bell button and the `b` key so both act on the notification shown to the owner
function _shown_bell(id) {
  return id != null && window._todoer_bin_bell?.id === id ? window._todoer_bin_bell.count : 0
}

function __bin_buttons(target) {
  const can_voice = _voice_can(target)
  _voice_sync(target, can_voice)
  const talk_kind = typeof _talk_has == 'function' && _talk_has() ? _talk_kind(target) : undefined
  if (typeof _talk_target_notify == 'function') _talk_target_notify(target, talk_kind)
  const found = target ? _bin_row(target) : null
  const list = found ? null : target ? _todo_list(target) : null
  const snoozed = found ? !!found.widget._snoozed : list == 'snoozed'
  const walk = _row_sequence()
  const base = found ? _row_buttons(found) : list ? _todo_buttons(target, list) : _history_can(target) ? _BIN_BUTTONS.filter(b => b.name == 'history') : []
  // show up and down wherever j/k would move: also with no selection or a non-todo item when a
  // mounted list holds a row (the owner, 2026-12-07: "prev/next buttons only appear when there is
  // a selection, but they could appear globally just like j/k are handled globally")
  const shown = base.some(b => b.name in _ROW_STEP) || !walk.seq.length ? base : [...base, ..._BIN_BUTTONS.filter(b => b.name in _ROW_STEP)]
  const bell_mark = found?.row.querySelector('mark.waits')
  const reply = !!found?.row.getAttribute('data-waits')
  const has_bell = shown.some(b => b.name == 'bell')
  const came_up = !reply && has_bell ? bell_mark?._came_up ?? _task_state(target)?.surfaced ?? 0 : 0
  window._todoer_bin_bell = target && came_up > 0 ? { id: target.id, count: came_up } : null
  const has_lc = typeof _last_change_can == 'function' ? _last_change_can() : typeof window != 'undefined' && typeof window._show_last_change == 'function'
  if (!has_lc && typeof window != 'undefined' && window._todoer_last_change) window._todoer_last_change = false
  const own = _voice_own_target(target)
  if (typeof _sync_last_change == 'function') _sync_last_change(own)
  const lc_on = has_lc && !!window._todoer_last_change
  const step_id = target?.id ?? null
  // (a row button is dim exactly where its press would select nothing)
  const specs = shown.map(b =>
    b.name in _ROW_STEP
      ? { ...b, color: _row_beside(found?.row ?? null, _ROW_STEP[b.name], walk) ? b.color : 'rgba(255, 255, 255, 0.25)', press: () => void (_pressed_item(b.name, step_id) && _row_step(step_id, _ROW_STEP[b.name])) }
      : {
          ...b,
          ...(b.name == 'done' ? { haptic: 'own' } : {}),
          title:
            b.name == 'snooze' && snoozed
              ? 'Unsnooze (s)'
              : b.name == 'history' && has_lc
                ? lc_on
                  ? 'Showing last change. Hide (h)'
                  : 'Show last change (h)'
                : b.title,
          color: b.name == 'history' && lc_on ? 'rgb(102, 255, 255)' : b.color,
          press:
            b.name == 'done'
              ? (e, btn) => {
                  let kind = 'light', claimed = false
                  const claim = k => {
                    if (claimed || !e || typeof window == 'undefined') return
                    claimed = true
                    window._haptic?.claim?.(btn ?? e.currentTarget, e, k)
                  }
                  try {
                    return _bin_press('done', target.id, undefined, {
                      on_complete: () => { kind = 'success' },
                      report: msg => { claim('light'); alert(msg) },
                    })
                  } finally {
                    claim(kind)
                  }
                }
              : () => _bin_press(b.name, target.id),
        }
  )
  // on a touch device while the voice panel's pill is registered, omit talk (and voice when the
  // reading function owns its own controls); keys v and Shift+v stay untouched
  let panel_touch = false
  try { panel_touch = typeof window != 'undefined' && !!window.matchMedia?.('(pointer: coarse)')?.matches && typeof window._key_buttons_pill == 'object' && window._key_buttons_pill?.name === 'voice' } catch {}
  const voice_btns = [panel_touch ? null : _talk_button(target, talk_kind), panel_touch && _voice_owns_controls() ? null : _voice_button(target, can_voice)].filter(Boolean)
  if (voice_btns.length) { const hi = specs.findIndex(s => s.name == 'history'), at = hi >= 0 ? hi + 1 : specs.findIndex(s => s.fixed); specs.splice(at < 0 ? specs.length : at, 0, ...voice_btns) }
  const dnd = _dnd_button()
  const link = _window_button()
  for (const extra of [dnd, link]) {
    if (!extra) continue
    const at = specs.findIndex(s => s.fixed)
    specs.splice(at < 0 ? specs.length : at, 0, extra)
  }
  // what is drawn, as one text: every render of a list comes through here, and buttons that
  // are the same are left standing (a button replaced between a press's two halves would lose
  // its click). This item's own code is part of it: an update draws them anew, with its presses
  const drawn = JSON.stringify([_todoer?.deephash ?? null, target?.id ?? null, came_up, specs.map(spec => [spec.name, spec.title, spec.color, !!spec.fixed, !!spec.optional])])
  let piece = document.querySelector('.todoer-bin-buttons')
  // handed over on the window in every case: a strip that is drawn later (its item installed or
  // updated after this) takes them from there and says so (`taken`: the piece of their own goes)
  // a newly created item whose label stays in the box has no saved id until Firestore acknowledges
  // it, and no app hook fires on that first save for a label selection; keep one named task on
  // _todoer alive while the selected item waits for its first save and history can be offered
  const need_save = !!target && !target.saved_id && _history_can({ saved_id: '_' })
  if (!need_save) _todoer?.cancel_task?.('bin-buttons-save')
  else if (typeof _todoer?.dispatch_task == 'function' && (!_todoer.pending_task?.('bin-buttons-save') || (_todoer.store && _todoer.store._bin_save_id !== target.id))) {
    const id = target.id
    if (_todoer.store) _todoer.store._bin_save_id = id
    let fast = 40 // 10 s at 250 ms, then 2 s until saved or left
    _todoer.dispatch_task(
      'bin-buttons-save',
      () => {
        const cur = _selected_item()
        if (cur?.id !== id || !_history_can({ saved_id: '_' })) return null
        if (cur.saved_id) {
          _bin_buttons(cur)
          return null
        }
        return fast > 0 && --fast ? 250 : 2000
      },
      250,
      250
    )
  }
  const changed = window._key_buttons_guests?.drawn !== drawn
  if (changed) window._key_buttons_guests = { drawn, buttons: specs, taken: () => void document.querySelector('.todoer-bin-buttons')?.remove() }
  const strip = window._key_buttons
  if (typeof strip?.guest == 'function') {
    piece?.remove() // a piece of their own, drawn before the strip could take them
    if (changed) strip.guest()
    _voice_check_strip()
    return
  }
  if (!specs.length && !piece) return
  let style = document.getElementById('todoer-bin-buttons-style')
  if (!style) {
    style = document.createElement('style')
    style.id = 'todoer-bin-buttons-style'
    document.head.appendChild(style)
  }
  if (style.textContent != _BIN_BUTTONS_CSS) style.textContent = _BIN_BUTTONS_CSS // an update of this item brings its look
  if (!piece) {
    piece = document.createElement('div')
    piece.className = 'todoer-bin-buttons'
    piece.hidden = true
    document.body.appendChild(piece)
  }
  if (piece._drawn !== drawn) {
    piece._drawn = drawn
    // the own piece sits at the lower left (its left edge is fixed), so marked buttons stand first
    const own = [...specs.filter(s => s.fixed), ...specs.filter(s => !s.fixed)]
    piece.replaceChildren(
      ...own.map(spec => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = spec.fill ? spec.name + ' fill' : spec.name
        if (spec.fixed) button.setAttribute('data-fixed', '1')
        if (spec.haptic) button.setAttribute('data-haptic', spec.haptic)
        button.style.color = spec.color
        button.title = spec.title
        button.setAttribute('aria-label', spec.title)
        button.innerHTML = `<svg viewBox="0 0 ${spec.box ?? 16} ${spec.box ?? 16}" aria-hidden="true"><path d="${spec.icon}"/></svg>`
        button.onmousedown = e => e.preventDefault() // the focus stays where it is (an open editor keeps its caret)
        button.onclick = e => spec.press(e, button)
        return button
      })
    )
  }
  _bin_buttons_room()
}

// watches each mounted widget's own .super-container for class toggles (.hidden on a folded
// pinned dot item or hideIndex cutoff) so the strip's up/down arrows stay current across fold
// and unfold without observing the rest of the page; one page-level observer, kept across code
// updates by delegating to window._todoer_vis_refresh
function _watch_list_visibility(widget) {
  if (typeof window == 'undefined' || typeof MutationObserver != 'function') return
  const host = widget?.closest?.('.super-container')
  if (!host || host.closest?.('#cache-div, .column.hidden')) return
  if (window._todoer_vis_refresh?._fn !== _bin_buttons) {
    const refresh = w => {
      if (w && typeof _watch_list_visibility == 'function') _watch_list_visibility(w)
      if (typeof _sync_marks == 'function') _sync_marks()
      if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
    }
    refresh._fn = _bin_buttons
    window._todoer_vis_refresh = refresh
  }
  let state = window._todoer_vis_obs
  if (!state) {
    state = { seen: new WeakSet(), obs: new MutationObserver(() => void window._todoer_vis_refresh?.()) }
    window._todoer_vis_obs = state
  }
  if (state.seen.has(host)) return
  state.seen.add(host)
  state.obs.observe(host, { attributes: true, attributeFilter: ['class'] })
}

// the lists that are on the page: a widget that the app has parked while its item is not drawn
// (in cache-div), in the hidden measurement column (.column.hidden), or in a folded or cutoff
// item (.super-container.hidden) is none of them; a visible list scrolled out of the viewport
// has none of those ancestors and stays included
function _mounted_lists() {
  return [...document.querySelectorAll('.todoer-widget')].filter(widget => {
    if (typeof _watch_list_visibility == 'function') _watch_list_visibility(widget)
    return !widget.closest?.('#cache-div, .column.hidden, .super-container.hidden')
  })
}

// the first mounted list that holds the item's row, with that row: { widget, row }, or null
function _bin_row(item) {
  let found = null
  _mounted_lists().forEach(widget => {
    const row = found ? null : [...widget.querySelectorAll('.list-item-container')].find(e => e.getAttribute('data-id') == item.id)
    if (row) found = { widget, row }
  })
  return found
}

// the window's switch as a button, or null where it is not shown: it is shown while this window
// could be linked (another window of the app is there) or is (its switch is on), whether or not
// a row is selected: what it does reaches beyond the rows (the owner, 2026-11-25: "the toggle
// button should probably only appear when there is a second window that could be linked. and
// since it takes effect outside of todoer items, it should probably be detached from its
// buttons and remain visible even when no todoer item is selected")
// the do-not-disturb switch as a button, or null on fixed shared views: dim when off, snooze-bin
// orange (fa4) when on, shown whether or not a row is selected
function _dnd_button() {
  if (_notify_fixed_view()) return null
  const on = _dnd_on()
  const spec = _BIN_BUTTONS.find(b => b.name == 'dnd')
  if (!spec) return null
  return { ...spec, ...(on ? { title: 'Do not disturb is on. Turn off (z)', color: '#fa4' } : {}), press: () => void _dnd_toggle(!on) }
}

function _window_button() {
  if (_notify_fixed_view()) return null
  const linked = _send_linked()
  if (!linked && !_send_peer()) return null
  const spec = _BIN_BUTTONS.find(b => b.name == 'window')
  return { ...spec, ...(linked ? { title: 'Linked with the other window. Unlink (w)', color: 'rgb(102, 255, 255)' } : {}), press: () => void _send_press() }
}

const _VOICE_BG = "An item is one note of the owner's notebook. Its first line usually begins with a label: a hash sign and a path. An inert section is text that an agent wrote into the item, as Markdown, most often a tree of bullets with bold lead-ins and tick boxes, links, and inline code. The items above an item are the levels of its label that are notes of their own, nearest first."
const _VOICE_OWN_MAX = 4000
const _VOICE_ASKED_MAX = 4000
const _VOICE_CTX_ITEM_MAX = 1500
const _VOICE_CTX_MAX = 6000
const _VOICE_SECTIONS_MAX = 12000
const _VOICE_PROMPT = `You are the voice of an agent that works for one person on their notes. Below is what the agent last wrote into one of their notes. Turn it into a short spoken message for that person, as the agent would say it to them in person.

How to speak:
- Say first what they most need to know or to decide, in one or two plain sentences.
- Then the few things that matter, in the order they would ask about them. Leave out what they would not miss.
- Whole sentences, in the first person, to "you". No lists, no headings, no symbols.
- Do not read out links, addresses, file paths, code, ids or long numbers. Name the thing instead ("the diff", "the second question").
- Keep the numbers that matter, rounded the way a person would say them.
- If the text asks them something, end with that question.
- At most 120 words, unless the text holds several separate questions: then one or two sentences for each.

What to show while speaking:
- Before a sentence that is about one passage of the note, write a line of its own that begins with SHOW: and then 2 to 8 words of that passage, as they read on the page: the words alone, without the Markdown marks around them and without a link's address.
- For a longer passage, write its first words, three dots and its last words on that line.
- Several SHOW lines in a row before one sentence show several passages at once.
- A line that says only SHOW: clears what is shown. Write it before a sentence that sums up or leaves the note.
- Copy only from the text under "What the agent wrote". Where no passage fits, write no SHOW line.

Write only the spoken sentences and the SHOW lines, nothing before or after them. The spoken sentences are plain prose; where a short pause helps, write [pause].

About these notes: {background}

The note: {label}

The notes above it, nearest first:
{context}

The rest of the note, outside the agent's sections:
{own}

What was asked for (the person's request, or a parent task's instruction). Use it to tell what matters in the answer, and do not read it out:
{asked}

What the agent wrote (turn THIS into speech):
{text}`
// region first-line heads from the bridge's writer (lib/mindpage_task_edit.py: TREE_HEAD, INSTRUCTION_HEAD, REQUEST_HEAD)
const _VOICE_TREE_HEAD = 'agent'
const _VOICE_PARENT_HEAD = 'parent'
const _VOICE_REQUEST_HEAD = 'request'
// the app's cached inert scan candidates for `item`, or null when missing or out of sync with `item.text`
function _voice_cands(item) {
  if (!item || item.id == null || typeof item.text != 'string' || typeof window == 'undefined' || typeof window.__item != 'function') return null
  let cands
  try { cands = window.__item(item.id)?.vaultScan?.candidates } catch { return null }
  if (!Array.isArray(cands) || !cands.length) return null
  let prev = 0
  for (const c of cands) {
    if (!c || typeof c != 'object' || !Number.isInteger(c.start) || !Number.isInteger(c.end) || c.start < prev || c.end < c.start || c.end > item.text.length || typeof c.source != 'string' || item.text.slice(c.start, c.end) !== c.source) return null
    prev = c.end
  }
  return cands
}
function _voice_read(item, full = true) {
  const cands = _voice_cands(item)
  if (!cands) return null
  let text = null, fallback = null, cand = null, fallback_cand = null
  const sections = full ? [] : null, asked = full ? [] : null
  for (const c of cands) {
    if (c.canonical !== true || typeof c.value != 'string') continue
    const s = c.value, nl = s.indexOf('\n'), head = nl < 0 ? s : s.slice(0, nl)
    if (sections) sections.push(s)
    if (head == _VOICE_TREE_HEAD) { if (nl >= 0) { if (!full) return true; text = s.slice(nl + 1); cand = c } }
    else if (head == _VOICE_PARENT_HEAD || head == _VOICE_REQUEST_HEAD) { const b = asked && nl >= 0 ? s.slice(nl + 1) : ''; if (b.trim()) asked.push(b) }
    else { if (!full) return true; fallback = s; fallback_cand = c }
  }
  if (text === null) { text = fallback; cand = fallback_cand }
  return text === null ? null : { cands, sections, asked, text, cand }
}
const _voice_has = () => typeof window != 'undefined' && typeof window._voice == 'function'
const _voice_owns_controls = () => { try { return _voice_has() && window._voice.ownsControls === true } catch { return false } }
const _voice_hash = () => { try { return typeof _todoer != 'undefined' ? _todoer?.deephash ?? null : null } catch { return undefined } }
const _voice_can = item => !!item && _voice_has() && !!_voice_read(item, false)
const _voice_on = item => !!item && typeof window != 'undefined' && window._todoer_voice?.id === item.id
const _voice_own_target = target => (typeof _send_linked == 'function' && _send_linked() && typeof _window_target == 'function' && !_window_target() ? null : target)
const _voice_mark_cut = s => (s ? s + (s.endsWith('\n') ? '' : '\n') : '') + '[cut]'
const _voice_cut = (s, max) => (s.length <= max ? s : _voice_mark_cut(s.slice(0, max)))
function _voice_context(item) {
  const out = []
  for (const level of Array.isArray(item?.ancestors) ? item.ancestors : []) {
    const anc = typeof level == 'string' && level ? _item(level, { silent: true }) : null
    if (anc) out.push({ id: anc.id || null, label: anc.label || level, text: String(anc.text ?? '') })
  }
  return out
}
function _voice_fmt_context(items) {
  if (!items.length) return 'none'
  const kept = []
  let len = 0, dropped = false
  for (const c of items) {
    const block = _voice_cut(`${c.label}\n${c.text}`, _VOICE_CTX_ITEM_MAX)
    const add = (kept.length ? 2 : 0) + block.length
    if (len + add > _VOICE_CTX_MAX) { dropped = true; break }
    kept.push(block)
    len += add
  }
  const out = kept.join('\n\n')
  return dropped ? _voice_mark_cut(out) : out
}
function _voice_fmt_sections(sections) {
  if (!sections.length) return ''
  const kept = [sections[sections.length - 1]]
  let len = kept[0].length, dropped = false
  for (let i = sections.length - 2; i >= 0; i--) {
    const add = 5 + sections[i].length
    if (len + add > _VOICE_SECTIONS_MAX) { dropped = true; break }
    kept.push(sections[i])
    len += add
  }
  const out = kept.reverse().join('\n---\n')
  return dropped ? '[cut]\n---\n' + out : out // (older sections left out: the mark leads)
}
function _voice_template() {
  const custom = _item('#' + 'voice', { silent: true })?.read?.('prompt')
  return typeof custom == 'string' && custom.trim() ? custom : _VOICE_PROMPT
}
function _voice_build_prompt(item, text, sections, asked, own, context) {
  const slots = { label: item.label || item.name || '', background: _VOICE_BG, text, asked: asked.length ? _voice_cut(asked.join('\n\n'), _VOICE_ASKED_MAX) : 'none', own: _voice_cut(own, _VOICE_OWN_MAX), sections: _voice_fmt_sections(sections), context: _voice_fmt_context(context) }
  return _voice_template().replace(/\{([a-z]+)\}/g, (m, k) => (Object.hasOwn(slots, k) ? slots[k] : m))
}
function _voice_section(element, marker) {
  if (!element || typeof element.querySelectorAll != 'function' || (element.nodeType != null && element.nodeType !== 1) || typeof marker != 'string' || !marker) return null
  let hit = null
  for (const el of element.querySelectorAll('[data-vault-marker]') ?? []) if (el?.getAttribute?.('data-vault-marker') === marker) { if (hit) return null; hit = el }
  return hit
}
function _voice_drawn(el) {
  try { return !!el && el.isConnected !== false && !el.classList?.contains?.('hidden') && !el.closest?.('.super-container.hidden, .column.hidden, [hidden]') }
  catch { return false }
}
function _voice_section_for(id, value = null) {
  try {
    if (typeof id != 'string' || !id || typeof value != 'string') return null
    const item = _item(id, { silent: true }), el = item?.elem
    if (!_voice_drawn(el)) return null
    const cands = _voice_cands(item)
    if (!cands) return null
    let hit = null
    for (const c of cands) { if (c.canonical === true && c.value === value) { if (hit) return null; hit = c } }
    return hit ? _voice_section(el, hit.marker) : null
  } catch { return null }
}
function _voice_payload(item, signal, read = _voice_read(item)) {
  if (!read) return null
  let pos = 0, out = ''
  for (const c of read.cands) { out += item.text.slice(pos, c.start); pos = c.end + (item.text[c.end] == '\n' ? 1 : 0) }
  const { sections, asked, text, cand } = read, own = (out + item.text.slice(pos)).trim(), context = _voice_context(item)
  const element = _voice_own_target(item) ? item.elem ?? null : null
  const section = _voice_drawn(element) ? _voice_section(element, cand?.marker) : null
  return { item: { id: item.id || null, saved_id: item.saved_id || null, label: item.label || null, name: item.name || null }, text, value: typeof cand?.value == 'string' ? cand.value : null, sections, asked, own, context, background: _VOICE_BG, prompt: _voice_build_prompt(item, text, sections, asked, own, context), element, section, signal }
}
function _voice_check_strip(sync = false) {
  if (typeof window == 'undefined' || !window._todoer_voice || _voice_owns_controls()) return
  if (sync && !window._key_buttons?.disposed) window._key_buttons?.show?.()
  const g = document.querySelector('.key-buttons-guests')
  if (!g) return
  const b = [...(g.children ?? [])].find(c => c.dataset?.guest == 'voice' || c.getAttribute?.('data-guest') == 'voice')
  const r = b?.getBoundingClientRect?.()
  if (g.hidden || !b || b.hidden || (r && r.width > 0 && (r.right > window.innerWidth || r.left < 0))) _voice_stop(true)
}
// single controller on window._todoer_voice ({ id, ctrl, hash, off }): any eval detaches prior
// listeners on stop, selection/eligibility loss or code update; handlers self-detach if code drops;
// window._todoer_voice_stopped_event holds the last keydown event that ended a call in capture
function _voice_stop(redraw = true, abort = true) {
  const cur = typeof window != 'undefined' ? window._todoer_voice : null
  if (!cur) return
  window._todoer_voice = null
  try { cur.off?.() } catch {}
  if (abort) try { cur.ctrl?.abort?.() } catch (err) { console.warn(`todoer: voice abort failed: ${err?.message ?? String(err)}`) }
  if (redraw) _bin_buttons(_selected_item())
}
const _voice_sync = (target, can = _voice_can(target)) => { const cur = typeof window != 'undefined' ? window._todoer_voice : null; if (cur && (cur.id !== target?.id || !can || (cur.hash != null && _voice_hash() !== cur.hash))) _voice_stop(false) }
const _in_field = () => { const a = document.activeElement; return !!(a && (a.isContentEditable || ['TEXTAREA', 'INPUT', 'SELECT'].includes(a.tagName))) }
const _voice_is_esc = e => e?.key == 'Escape' || (e?.key == null && e?.code == 'Escape')
const _voice_take = e => { e.preventDefault?.(); e.stopImmediatePropagation?.() }
const _voice_no_modal = () => { try { return typeof window._modal_visible == 'function' && !window._modal_visible() } catch { return false } }
function _voice_hold_esc() {
  const evs = ['keydown', 'keyup', 'blur']
  const drop = e => { if (e?.type == 'keydown' && _voice_is_esc(e) && e.repeat === true) _voice_take(e); else for (const t of evs) window.removeEventListener(t, drop, true) }
  for (const t of evs) window.addEventListener(t, drop, true)
}
function _voice_press(item = _selected_item(), read = null) {
  if (typeof window == 'undefined') return
  if (window._todoer_voice) return _voice_stop()
  if (!item || !_voice_has()) return
  const got = read ?? _voice_read(item)
  if (!got) return
  const fn = window._voice, ctrl = new AbortController(), hash = _voice_hash()
  const on_esc = e => {
    if (window._todoer_voice !== run) return void run.off()
    const stale = hash != null && _voice_hash() !== hash
    const esc = _voice_is_esc(e)
    if (!stale && !esc) return
    const take = esc && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && _voice_no_modal() && !_in_field()
    if (e) window._todoer_voice_stopped_event = e
    _voice_stop(!stale)
    if (take) document.addEventListener('keydown', ev => { if (ev === e && !ev.defaultPrevented) { _voice_take(ev); _voice_hold_esc() } }, { once: true })
  }
  const on_room = () => { if (window._todoer_voice !== run) return void run.off(); if (hash != null && _voice_hash() !== hash) return void _voice_stop(false); _bin_buttons_room() }
  const run = { id: item.id, ctrl, hash, off: () => { window.removeEventListener('keydown', on_esc, true); window.removeEventListener('resize', on_room); window.visualViewport?.removeEventListener?.('resize', on_room); document.removeEventListener?.('focusin', on_room) } }
  const end = (failed, err) => { if (window._todoer_voice === run) { if (failed) console.warn(`todoer: voice failed: ${err?.message ?? String(err)}`); _voice_stop(hash == null || _voice_hash() === hash, false) } }
  window._todoer_voice = run
  window.addEventListener('keydown', on_esc, true)
  window.addEventListener('resize', on_room)
  window.visualViewport?.addEventListener?.('resize', on_room)
  document.addEventListener?.('focusin', on_room)
  let out
  try { out = Promise.resolve(fn.call(window, _voice_payload(item, ctrl.signal, got))) } catch (err) { out = Promise.reject(err) }
  out.then(() => end(false), err => end(true, err))
  if (window._todoer_voice === run) _bin_buttons(_selected_item())
}
function _voice_button(target, can = _voice_can(target)) {
  const spec = can && _BIN_BUTTONS.find(b => b.name == 'voice')
  if (!spec) return null
  const run = _voice_on(target) ? window._todoer_voice : null
  const press = run
    ? () => { if (window._todoer_voice === run) _voice_stop(run.hash == null || _voice_hash() === run.hash) }
    : () => { if (typeof window != 'undefined' && window._todoer_voice) return void _voice_stop(); const live = _pressed_item('voice', target.id); if (live) _voice_press(live) }
  return { ...spec, ...(run ? { title: 'Stop the voice (v)', color: 'rgb(102, 255, 255)', optional: false } : { optional: true }), press }
}
function _voice_target() {
  const named = _selected_item()
  const drafted = _selected_item(typeof MindBox != 'undefined' ? MindBox.get?.() ?? '' : '')
  if (!named || !drafted || named.id == null || named.id === '' || named.id !== drafted.id) return null
  return named
}
function _voice_ref_matches(item, ref) {
  if (!item || !ref || typeof ref != 'object') return false
  const idOk = typeof ref.id == 'string' && ref.id.length > 0
  const savedOk = typeof ref.saved_id == 'string' && ref.saved_id.length > 0
  if (!idOk && !savedOk) return false
  if (idOk && item.id !== ref.id) return false
  if (savedOk && item.saved_id !== ref.saved_id) return false
  return true
}
function _voice_ready(ref = null) {
  try {
    if (typeof window == 'undefined' || window._todoer_voice) return false
    const target = _voice_target()
    if (!target) return false
    if (ref != null && !_voice_ref_matches(target, ref)) return false
    return _voice_can(target)
  } catch {
    return false
  }
}
function _voice_press_key() {
  try {
    if (typeof window == 'undefined') return false
    if (window._todoer_voice) {
      _voice_stop()
      return true
    }
    const named = _voice_target()
    const read = named && _voice_has() ? _voice_read(named, true) : null
    if (!read) return false
    _voice_press(named, read)
    return true
  } catch {
    return false
  }
}
const _talk_has = () => typeof window != 'undefined' && typeof window._voice_talk == 'function'
const _talk_notify = { action: 'talk', title: 'Talk about this', prefix: '[voice] Tell me about this' }
const _talk_notify_lines = { question: 'Tell me about this question', checkin: 'Tell me about this check-in', done: 'Tell me what was done here', blocked: 'Tell me what blocks this', proposal: 'Tell me about this proposal', budget: 'Tell me about this budget stop', reply: 'Tell me about this reply', item: 'Tell me about this item', interrupted: 'Tell me why this was interrupted', taken: 'Tell me about this take-back', unsnoozed: 'Tell me about this reminder' }
const _talk_can_bg_text = () => _talk_has() && window._voice_talk.supportsText === true && window._voice_talk.supportsBackgroundText === true && !window._readonly
// the talk button's saved-item lookup and text (see the header): sentence by kind, then strict name without hash sign or `id:` and saved id
const _talk_notify_safe = /^[A-Za-z0-9_/-]{1,120}$/
const _talk_notify_reason = r => (typeof r == 'string' && /^[a-z]{1,20}$/.test(r) ? r : null)
function _talk_saved_item(ref) {
  if (typeof ref != 'string' || !ref) return null
  const item = _item(ref, { silent: true })
  return item && item.saved_id === ref ? item : null
}
function _talk_notify_text(reason, name, id) {
  const safe = v => typeof v == 'string' && _talk_notify_safe.test(v)
  const who = typeof name == 'string' && name[0] == '#' && safe(name.slice(1)) ? name.slice(1) : safe(id) ? 'id:' + id : ''
  const tag = _talk_notify_reason(reason)
  if (tag && !Object.hasOwn(_talk_notify_lines, tag)) return `${_talk_notify.prefix}: [${tag}]${who ? ' ' + who : ''}`
  const head = tag ? '[voice] ' + _talk_notify_lines[tag] : _talk_notify.prefix
  return who ? `${head}: ${who}` : head
}
const _talk_can_name = () => typeof window != 'undefined' && typeof window._name_item == 'function'
const _talk_can_name_default = () => typeof window != 'undefined' && typeof window._name_item_default == 'function'
const _talk_can_deliver_once = () => typeof window != 'undefined' && window._notification_click_talk_once === true
function _talk_label_occupied(candidate) {
  if (typeof candidate != 'string' || !candidate.startsWith('#')) return false
  const low = candidate.toLowerCase(), sub = low + '/'
  let labels = null
  if (typeof _labels == 'function') labels = _labels()
  else if (typeof window != 'undefined' && typeof window._labels == 'function') labels = window._labels()
  else if (typeof window != 'undefined' && Array.isArray(window.__items)) {
    labels = []
    for (const it of window.__items) {
      const lbl = it?.labelText ?? it?.label
      if (typeof lbl == 'string' && lbl) labels.push(lbl)
    }
  }
  if (labels) {
    for (const raw of labels) {
      if (typeof raw != 'string') continue
      const k = raw.toLowerCase()
      if (k === low || k.startsWith(sub)) return true
    }
  }
  if (typeof _exists == 'function' && _exists(candidate, true)) return true
  if (typeof window != 'undefined' && typeof window._exists == 'function' && window._exists(candidate, true)) return true
  return false
}
function _talk_child_header(item, childPrefix) {
  try {
    if (!item || typeof childPrefix != 'string') return null
    const candidate = childPrefix.trim().split(/\s/, 1)[0]
    if (candidate.startsWith('#') && _talk_label_occupied(candidate)) return null
    const fn = typeof window != 'undefined' ? window._customize_child : null
    if (typeof fn != 'function') return null
    const out = fn.call(window, item, childPrefix)
    return typeof out == 'string' && out ? out : null
  } catch {
    return null
  }
}
function _talk_notify_run(item, reason, { once = false } = {}) {
  const child_text = _talk_notify_text(reason)
  const ref = item.saved_id, id = item.id
  const fallback_id = () => _talk_press(null, _talk_notify_text(reason, null, ref))
  const fallback_cur = target => _talk_press(null, _talk_notify_text(reason, target?.name, target ? target.saved_id : ref))
  if (!_corpus_current(window) || _held()) return fallback_id()
  const kind = _talk_kind(item)
  const one_window = once || _talk_can_deliver_once()
  if (kind == 'follow') return one_window ? _talk_press(item, child_text) : fallback_cur(item)
  if (kind != 'name') return fallback_cur(item)
  if (!id || !_talk_can_name_default() || !one_window || window._todoer_talk_naming) return fallback_id()
  const fail = err => console.error(`todoer: voice talk naming failed: ${err?.message ?? err?.reason ?? String(err)}`)
  try {
    Promise.resolve(window._name_item_default.call(window, id)).then(name => {
      if (_notify_account_left() || !_talk_can_bg_text() || _notify_fixed_view()) return
      if (typeof name != 'string' || !name.startsWith('#') || !_corpus_current(window) || _held()) return fallback_id()
      const named = _talk_saved_item(ref)
      if (named && named.id === id && named.name === name && _talk_kind(named) == 'follow') _talk_press(named, child_text)
      else if (named && named.id === id && named.name === name) fallback_cur(named)
      else fallback_id()
    }).then(undefined, fail)
  } catch (err) { fail(err) }
}
function _talk_alt_held() {
  const now = Date.now()
  const { last_tick, hold_until = 0 } = _todoer?.store ?? {}
  return now < _resume_hold({ last_tick, now, hold_until })
}
function _talk_alt_ready() {
  return _talk_can_bg_text() && !_notify_account_left() && !_notify_fixed_view()
}
function _talk_alt_target(named = _selected_item()) {
  if (!_talk_alt_ready()) return null
  const item = _talk_saved_item(named?.saved_id)
  return item && item.id === named.id ? item : null
}
function _talk_alt_kind(item) {
  if (!item) return null
  if (!_corpus_current(window) || _talk_alt_held()) return 'new'
  const kind = _talk_kind(item)
  if (kind == 'follow') return 'follow'
  if (kind == 'name' && item.id && _talk_can_name_default() && !window._todoer_talk_naming) return 'name'
  return 'new'
}
const _talk_titles = { name: 'Ask for a name, then voice chat (Shift+v)', new: 'Start a new voice chat (Shift+v)' }
function _talk_kind(item) {
  if (!item) return 'new'
  const fn = typeof window != 'undefined' ? window._customize_child : null, label = typeof item.label == 'string' ? item.label : ''
  if (typeof fn != 'function') return 'held'
  try {
    const out = fn.call(window, item, label + '/0 ')
    if (typeof out != 'string' || !out) return 'new'
    return item.saved_id ? (typeof item.name == 'string' && item.name.startsWith('#') ? 'follow' : _talk_can_name() ? 'name' : 'held') : 'held'
  } catch { return 'held' }
}
function _talk_target_for(named, preKind = undefined) {
  if (!named || named.id == null || named.id === '') return null
  const kind = preKind !== undefined ? preKind : _talk_kind(named)
  if (kind == 'follow') return { id: named.id, saved_id: named.saved_id || null, label: named.label || null, name: named.name || null }
  if (
    kind == 'name' &&
    typeof named.saved_id == 'string' &&
    named.saved_id &&
    _talk_can_name_default() &&
    !window._todoer_talk_naming &&
    _corpus_current(window) &&
    !_talk_alt_held()
  ) {
    return { id: named.id, saved_id: named.saved_id, label: named.label || null, name: null, unnamed: true }
  }
  return null
}
function _talk_target() {
  try {
    const named = _selected_item(), drafted = _selected_item(typeof MindBox != 'undefined' ? MindBox.get?.() ?? '' : '')
    if (!named || !drafted || named.id == null || named.id === '' || named.id !== drafted.id) return null
    return _talk_target_for(named)
  } catch { return null }
}
function _talk_target_sig(target, preKind = undefined) {
  try {
    const tid = target?.id ?? ''
    const t = target ? _talk_target_for(target, preKind) : null
    if (!tid && !t) return ''
    return `${tid}|${t?.id ?? ''}|${t?.saved_id ?? ''}|${t?.label ?? ''}|${t?.name ?? ''}|${t?.unnamed === true ? '1' : ''}`
  } catch { return '' }
}
function _talk_target_notify(target, preKind = undefined) {
  if (typeof window == 'undefined') return
  const fn = window._voice_talk_target_changed
  if (typeof fn != 'function') {
    delete window._todoer_talk_target_sig
    return
  }
  if (window._mindboxDebounced) return
  if (target === undefined && typeof _selected_item == 'function') target = _selected_item()
  const sig = _talk_target_sig(target, preKind)
  const prev = window._todoer_talk_target_sig ?? ''
  if (sig === prev) return
  window._todoer_talk_target_sig = sig
  try { fn.call(window) } catch {}
}
async function _talk_name(target) {
  let token = null
  const clear = () => {
    try {
      if (token && typeof window != 'undefined' && window._todoer_talk_naming === token) delete window._todoer_talk_naming
    } catch {}
  }
  try {
    if (typeof window == 'undefined' || !target || typeof target != 'object' || Array.isArray(target)) return null
    const id = target.id, ref = target.saved_id
    if (typeof id != 'string' || !id || typeof ref != 'string' || !ref) return null
    if (window._readonly || _notify_account_left() || _notify_fixed_view()) return null
    if (!_corpus_current(window) || _held()) return null
    if (!_talk_can_name_default() || window._todoer_talk_naming) return null
    const before = _talk_saved_item(ref)
    if (!before || before.id !== id || _talk_kind(before) != 'name') return null
    const live = _talk_target()
    if (!live || live.unnamed !== true || live.id !== id || live.saved_id !== ref) return null
    token = {}
    window._todoer_talk_naming = token
    const name = await window._name_item_default.call(window, id)
    clear()
    if (window._readonly || _notify_account_left() || _notify_fixed_view()) return null
    if (typeof name != 'string' || !name.startsWith('#') || name.length < 2 || !_corpus_current(window) || _held()) return null
    const named = _talk_saved_item(ref)
    if (!named || named.id !== id || named.name !== name || _talk_kind(named) != 'follow') return null
    return { id: named.id, saved_id: named.saved_id || null, label: named.label || null, name: named.name || null }
  } catch {
    return null
  } finally {
    clear()
  }
}
function _talk_goto(id, opts = null) {
  try {
    if (typeof id != 'string' || !id || _notify_fixed_view()) return false
    const item = _item(id, { silent: true })
    if (!item) return false
    if (_notify_is_target(item)) return (_notify_show_here(item, null), true)
    return !!(opts?.local ? _open_here(item) : _select_item(item))
  } catch { return false }
}
const _talk_scan_max = 2000
const _talk_label_raw_max = 400
const _talk_label_max = 40
const _talk_preview_max = 80
const _talk_name_min_prefix = 10
const _talk_hidden_tag_re = /^#_[^#\s<>&?!,.;:"'`(){}[\]]+$/
const _talk_bidi_re = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]+/g
const _talk_status_words = new Set(['delegated', 'working', 'waiting', 'checkin', 'question', 'proposal', 'done', 'blocked', 'budget', 'taken', 'interrupted'])
function _talk_named_item(name, id, saved_id) {
  if (typeof name != 'string' || !name.startsWith('#') || name.length < 2) return null
  const found = _item(name, { silent: true })
  return found && found.id === id && found.saved_id === saved_id ? found : null
}
const _talk_name_matches = (name, id, saved_id) => !!_talk_named_item(name, id, saved_id)
function _talk_cut(t, n) {
  if (t.length <= n) return t
  const hi = t.charCodeAt(n - 1), lo = t.charCodeAt(n)
  return t.slice(0, hi >= 0xD800 && hi <= 0xDBFF && lo >= 0xDC00 && lo <= 0xDFFF ? n - 1 : n)
}
const _talk_clip = (s, max) => (s.length > max ? _talk_cut(s, max - 3).trimEnd() + '...' : s)
function _talk_strip_own_name(line, name) {
  if (!name) return line
  const t = line.trimStart()
  return t.slice(0, name.length).toLowerCase() === name.toLowerCase() && (t[name.length] == null || /\s/.test(t[name.length])) ? t.slice(name.length) : line
}
function _talk_narrow_line(line) {
  let s = _talk_cut(String(line ?? ''), _talk_label_raw_max)
  s = s.replace(_talk_bidi_re, '').replace(/⟦[^⟧]*⟧/g, ' ')
  if (s.includes('-->')) s = s.replace(/<!--.*?-->/g, ' ')
  const openComment = s.indexOf('<!--')
  if (openComment >= 0) s = s.slice(0, openComment)
  if (s.includes('\x3e\x3e')) s = s.replace(/\x3c\x3c.*?\x3e\x3e/g, ' ')
  return s
    .replace(/@\{[^}]*\}@/g, ' ')
    .replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(^|[\s<>&?!,.;:"'`(){}[\]*~_\\#])(?:#[^#\s<>&?!,.;:"'`(){}[\]*~\\]+)+/g, '$1 ')
    .replace(/^\s*(?:>\s*)+/, '')
    .replace(/^\s*(?:[-+*]\s+)?\[[ xX]\](?:\s+|$)/, '')
    .replace(/^\s*[-+*](?:\s+|$)/, '')
    .replace(/(?<=[\p{L}\p{N}])_+(?=[\p{L}\p{N}])/gu, ' ')
    .replace(/[<>{}|\\]/g, ' ')
    .replace(/[*_`~[\]#]/g, '')
    .replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
function _talk_chat_header(firstLine, name) {
  const s = firstLine.trim(), stripped = _talk_strip_own_name(s, name)
  if (!name || stripped === s) return false
  const tail = stripped.replace(/(?:^|\s)(?:\[[a-z]+\]\s+)?#todo(?:\s+\[[a-z]+\])?(?=\s|$)/i, ' ')
  return tail.split(/\s+/).filter(Boolean).every(w => _talk_hidden_tag_re.test(w))
}
function _talk_strip_todo(src, off) {
  const ls = src.lastIndexOf('\n', off) + 1, le = src.indexOf('\n', off)
  const line = src.slice(ls, le < 0 ? src.length : le), rel = off - ls
  if (line[rel - 1] === '(') {
    const pm = line.slice(0, rel - 1).match(/\[([a-z]+)\]$/)
    if (pm && _talk_status_words.has(pm[1])) return null
  }
  let start = rel, end = rel + 5
  if (_snippet_uses_suffix(src, off)) {
    const m = _marker_of(line.slice(rel))
    if (m && m.suffix) {
      const mEnd = rel + 8 + m.word.length
      if (line[mEnd] === '(') {
        if (_talk_status_words.has(m.word)) return null
      } else end = mEnd
    }
  } else {
    const m = _marker_of(line.slice(0, rel + 5))
    if (m && !m.suffix) start = rel - (m.word.length + 3)
  }
  let before = line.slice(0, start), after = line.slice(end)
  if (before.endsWith('(') && after.startsWith(')')) { before = before.slice(0, -1); after = after.slice(1) }
  return { ls, le, line: before + ' ' + after, hadColon: after.startsWith(':') }
}
function _talk_chat_user_text(rest, name, isTodo) {
  let start = -1, end = rest.length
  for (const m of rest.matchAll(CHAT_DELIMITER)) {
    if (start >= 0) { end = m.index; break }
    if (m[1].toLowerCase() == 'user') start = m.index + m[0].length
  }
  if (start < 0) return ''
  let turn = rest.slice(start, end)
  if (isTodo) {
    const off = _todo_offset(turn)
    if (off >= 0) {
      const stripped = _talk_strip_todo(turn, off)
      if (!stripped) return ''
      turn = turn.slice(0, stripped.ls) + stripped.line + (stripped.le < 0 ? '' : turn.slice(stripped.le))
    }
  }
  turn = turn.replace(_talk_bidi_re, '').replace(/^\s*\[voice\](?:\s+|$)/i, '')
  for (const line of turn.split('\n')) {
    const clean = _talk_narrow_line(_talk_strip_own_name(line, name))
    if (clean) return clean
  }
  return ''
}
function _talk_item_text(item) {
  const raw = typeof item?.read == 'function' ? item.read() : item?.text
  const view = typeof raw == 'string' ? raw : ''
  if (!view) return ''
  let truncated = view.length > _talk_scan_max, scan = view
  if (truncated) {
    const cut = view.lastIndexOf('\n', _talk_scan_max)
    if (cut < 0) return ''
    scan = view.slice(0, cut)
  }
  if (/\r(?!\n|$)|[\u2028\u2029]/.test(scan)) return ''
  if (scan.includes('\r')) scan = scan.replace(/\r\n/g, '\n')
  const stop = scan.search(/(?:^|\n)[ \t]*```|<(?:style|script)(?=[\s>/]|$)/i)
  if (stop >= 0) { scan = scan.slice(0, Math.max(0, scan.lastIndexOf('\n', stop))); truncated = true }
  if (scan.includes('<!--') || (truncated && /<\/?\w/.test(scan.replace(CHAT_DELIMITER, m => m.trimStart().slice(2))))) return ''
  const ownName = typeof item?.name == 'string' && item.name.startsWith('#') ? item.name : ''
  const headerName = ownName || (typeof item?.label == 'string' && item.label.startsWith('#') ? item.label : '')
  const nl = scan.indexOf('\n'), firstLine = nl < 0 ? scan : scan.slice(0, nl), rest = nl < 0 ? '' : scan.slice(nl + 1)
  const isTodo = _notify_is_todo(item)
  let out = ''
  if (scan.search(CHAT_DELIMITER) >= 0) {
    out = _talk_chat_header(firstLine, headerName) && rest.search(CHAT_DELIMITER) >= 0 ? _talk_chat_user_text(rest, headerName, isTodo) : ''
  } else if (isTodo) {
    const off = _todo_offset(scan)
    if (off >= 0) {
      const stripped = _talk_strip_todo(scan, off)
      if (!stripped) return ''
      out = _talk_narrow_line(_talk_strip_own_name(stripped.line, headerName))
      if (stripped.hadColon) out = out.replace(/^:\s*/, '').trim()
      if (!out && stripped.ls === 0) return ''
    } else if (truncated) return ''
    if (!out) out = _talk_narrow_line(_talk_strip_own_name(firstLine, headerName))
  } else {
    out = _talk_narrow_line(_talk_strip_own_name(firstLine, headerName))
  }
  if (!out) return ''
  if (ownName) {
    const bare = ownName.slice(1), lc = out.toLowerCase()
    if (lc === ownName.toLowerCase() || lc === bare.toLowerCase() || lc === _talk_narrow_line(bare).toLowerCase()) return ''
  }
  return out
}
function _talk_display_text(item, max = _talk_preview_max) {
  try {
    const text = _talk_item_text(item)
    return text ? _talk_clip(text, max) : ''
  } catch {
    return ''
  }
}
function _talk_selected() {
  try {
    const t = _talk_target()
    if (!t || typeof t.id != 'string' || !t.id || typeof t.saved_id != 'string' || !t.saved_id) return null
    if (t.unnamed === true) {
      if ((typeof window != 'undefined' && window._readonly) || _notify_fixed_view() || _notify_account_left()) return null
      const item = _talk_saved_item(t.saved_id)
      if (!item || item.id !== t.id || item.editing || item.editable === false) return null
      const textLen = typeof item.text == 'string' ? item.text.length : 0
      const caps = _notify_write_caps()
      if (caps && textLen + _talk_name_min_prefix >= caps.whole) return null
      const preview = _talk_display_text(item)
      const label = preview ? _talk_clip(preview, _talk_label_max) : 'item'
      return { id: t.id, saved_id: t.saved_id, name: '', label, canAutoName: true, ...(preview ? { preview } : {}) }
    }
    const item = _talk_named_item(t.name, t.id, t.saved_id)
    if (!item) return null
    const preview = _talk_display_text(item)
    return { id: t.id, saved_id: t.saved_id, name: t.name, label: t.name, canAutoName: false, ...(preview ? { preview } : {}) }
  } catch {
    return null
  }
}
async function _talk_ensure_name(ref) {
  let id, saved_id
  try {
    if (!ref || typeof ref != 'object' || Array.isArray(ref)) return { ok: false, reason: 'bad-ref' }
    id = ref.id
    saved_id = ref.saved_id
    if (typeof id != 'string' || !id || typeof saved_id != 'string' || !saved_id) return { ok: false, reason: 'bad-ref' }
  } catch {
    return { ok: false, reason: 'bad-ref' }
  }
  try {
    if (typeof window != 'undefined' && window._todoer_talk_naming) return { ok: false, reason: 'busy' }
    const item = _talk_saved_item(saved_id)
    if (!item || item.id !== id) return { ok: false, reason: 'item-not-found' }
    if (_talk_kind(item) == 'follow') {
      if (!_talk_name_matches(item.name, item.id, item.saved_id)) return { ok: false, reason: 'cannot-name' }
      return { ok: true, id: item.id, saved_id: item.saved_id, name: item.name, label: item.name }
    }
    const res = await _talk_name({ id, saved_id })
    if (!res || res.id !== id || res.saved_id !== saved_id || !_talk_name_matches(res.name, id, saved_id)) {
      return { ok: false, reason: 'cannot-name' }
    }
    return { ok: true, id: res.id, saved_id: res.saved_id, name: res.name, label: res.name }
  } catch {
    return { ok: false, reason: 'cannot-name' }
  }
}
const _talk_quote_re = /^[\p{L}\p{N} ,;:?!'()\-+%=.]+$/u
const _talk_digit_re = /^\p{Nd}$/u
function _talk_valid_quote(q) {
  if (typeof q != 'string' || q.length < 1 || q.length > 2000 || !_talk_quote_re.test(q) || q.trim() !== q) return false
  const chars = Array.from(q)
  for (let i = 0; i < chars.length; i++) {
    if (chars[i] !== '.') continue
    if (!(i + 1 === chars.length || chars[i + 1] === ' ' || (i > 0 && _talk_digit_re.test(chars[i - 1]) && _talk_digit_re.test(chars[i + 1])))) return false
  }
  return true
}
function _talk_selection_quote(fn = typeof window != 'undefined' ? window._voice_talk : null) {
  try {
    const hasReader = typeof fn?.selectionQuote == 'function'
    const reader = hasReader ? fn.selectionQuote : typeof window != 'undefined' ? window._selection_quote : null
    if (typeof reader != 'function') return ''
    const q = hasReader ? reader.call(fn) : reader.call(window)
    return _talk_valid_quote(q) ? q : ''
  } catch {
    return ''
  }
}
function _talk_press(item, text, quote) {
  const fn = typeof window != 'undefined' ? window._voice_talk : null
  if (typeof fn != 'function') return
  const hasText = typeof text == 'string'
  const hasReader = typeof fn.selectionQuote == 'function'
  const q = hasText ? '' : quote !== undefined ? (_talk_valid_quote(quote) ? quote : '') : _talk_selection_quote(fn)
  const quoteProp = hasText ? {} : q ? { quote: q } : hasReader ? { quote: '' } : {}
  const preview = item ? _talk_display_text(item) : ''
  const arg = { item: item ? { id: item.id || null, saved_id: item.saved_id || null, label: item.label || null, name: item.name || null, ...(preview ? { preview } : {}) } : null, ...(hasText ? { text } : quoteProp) }
  const fail = err => console.error(`todoer: voice talk failed: ${err?.message ?? err?.reason ?? String(err)}`)
  try { const out = fn.call(window, arg); if (out && typeof out.then == 'function') Promise.resolve(out).then(undefined, fail) } catch (err) { fail(err) }
}
function _talk_run(kind, item) {
  if (kind != 'name') return _talk_press(kind == 'follow' ? item : null)
  const id = item?.id
  if (!_talk_can_name() || !id || window._todoer_talk_naming) return
  const quote = _talk_selection_quote()
  const token = {}, clear = () => { if (window._todoer_talk_naming === token) delete window._todoer_talk_naming }
  const fail = err => { clear(); console.error(`todoer: voice talk naming failed: ${err?.message ?? String(err)}`) }
  window._todoer_talk_naming = token
  try {
    Promise.resolve(window._name_item.call(window, id)).then(name => {
      clear()
      if (typeof name != 'string' || !name) return
      const named = _selected_item(), drafted = _selected_item(typeof MindBox != 'undefined' ? MindBox.get?.() ?? '' : '')
      if (named?.id === id && drafted?.id === id && _talk_kind(named) == 'follow') _talk_press(named, undefined, quote)
    }, fail)
  } catch (err) { fail(err) }
}
function _talk_button(target, preKind = undefined) {
  const kind = preKind !== undefined ? preKind : _talk_has() ? _talk_kind(target) : 'held'
  const spec = kind != 'held' && _BIN_BUTTONS.find(b => b.name == 'talk')
  if (!spec) return null
  const id = target?.id ?? null, hash = _voice_hash(), title = _talk_titles[kind] ?? spec.title
  let used = false
  return { ...spec, title, press: () => { if (window._todoer_talk_naming) return; const stale = hash != null && _voice_hash() !== hash; if (stale && used) return; if (stale) used = true; if (!_talk_has()) return; const live = _pressed_item('talk', id), item = id === null ? null : live; if (live && _talk_kind(item) == kind) _talk_run(kind, item) } }
}

// the row buttons and their keys: which way each goes in the walk
const _ROW_STEP = { up: -1, down: 1 }

// the keys of a row's other buttons, by the key's code: the first letter of what each button
// says, x for the delete button (the owner, 2026-11-25, of this suggestion: "i want them")
const _BIN_KEYS = { KeyA: 'agent', KeyD: 'done', KeyS: 'snooze', KeyX: 'cancel', KeyB: 'bell', KeyH: 'history', KeyU: 'owner' }

// the github history address the pusher opens for an item (pusher.js, _on_command_history),
// read from its own store without saving or prompting; null where the pusher item is absent or
// its commands are off, where it has no destination of two path-safe names, or where the item is
// not saved yet (a destination is enough: the pusher's own history command asks for no token)
function _history_url(item) {
  if (!item?.saved_id) return null
  const pusher = _item('#pusher', { silent: true })
  if (!pusher) return null
  if (Array.isArray(pusher.tags_raw) && (pusher.tags_raw.includes('#_debug') || !pusher.tags_raw.includes('#_listen'))) return null
  const dest = pusher._global_store?.dest
  if (typeof dest != 'string') return null
  // two path-safe name parts alone: a query, a fragment or a dot segment in the destination would
  // change which page the address opens (the pusher's own prompt takes any two nonempty parts)
  const parts = dest.trim().split('/')
  if (parts.length != 2 || !parts.every(part => /^[A-Za-z0-9._-]+$/.test(part) && part != '.' && part != '..')) return null
  const [owner, repo] = parts
  return `https://github.com/${owner}/${repo}/commits/master/items/${item.saved_id}.md`
}

// whether this document can use the in-place last-change view (signed-in owner page with the app
// function present; unavailable on shared views, anonymous/signed-out pages, or a left account)
function _last_change_can() {
  if (typeof window == 'undefined' || typeof window._show_last_change != 'function') return false
  if (typeof _notify_fixed_view == 'function' && _notify_fixed_view()) return false
  if (window._notification_account_left) return false
  if (window._user === null || window._user?.uid === 'anonymous') return false
  return true
}

// records this window's toggle decision with a monotonic timestamp and sends it when linked
function _send_last_change(on) {
  window._todoer_last_change = !!on
  window._todoer_last_change_at = Math.max(Date.now(), (Number(window._todoer_last_change_at) || 0) + 1)
  if (typeof _send_partner == 'function' && _send_partner()) window._todoer_windows?.say?.('last_change')
}

// whether the history button and h key are offered for `item`: every saved item when the app
// exposes the in-place last-change view, else only where the pusher can build a github address
function _history_can(item) {
  if (!item?.saved_id) return false
  return _last_change_can() || !!_history_url(item)
}

// feeds mounted todo lists' rows (or a linked list window's shared row ids) to the app's
// background last-change prefetch while the view is on in this window
function _prefetch_last_change() {
  if (typeof window == 'undefined' || !window._todoer_last_change || typeof window._prefetch_last_change != 'function') return
  const own = typeof _window_target == 'function' ? _window_target() : null
  if (!own?.saved_id) return
  let seq = []
  try {
    if (typeof _row_sequence == 'function') seq = _row_sequence()?.seq ?? []
  } catch (e) {}
  const ids = seq.length
    ? seq.map(r => r.item?.id).filter(Boolean)
    : Array.isArray(window._todoer_lc_rows)
      ? window._todoer_lc_rows
      : []
  window._prefetch_last_change(ids)
}

// switches the persistent last-change toggle off (stored on window so it survives fresh item
// evaluations), clears the app's in-place view, tells a linked partner, and redraws the strip
function _last_change_off() {
  if (typeof window == 'undefined' || !window._todoer_last_change) return
  window._todoer_lc_rows = null
  _send_last_change(false)
  if (typeof window._show_last_change == 'function') window._show_last_change(null)
  if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
}

// while the last-change toggle is on, keeps this window's in-place view aimed at its own target
// saved item (or cleared when this window has no saved target of its own)
function _sync_last_change(target) {
  if (typeof window == 'undefined' || typeof window._show_last_change != 'function' || !window._todoer_last_change) return
  if (target?.saved_id) {
    if (!window._show_last_change(target.id, { history_url: _history_url(target), on_close: _last_change_off })) {
      window._todoer_last_change = false
    } else if (typeof _prefetch_last_change == 'function') _prefetch_last_change()
  } else window._show_last_change(null)
}

// the buttons that the row of a listed item has ({ widget, row }, from _bin_row), in their order:
// its bell where it has one, history where offered for the item, its list's bins, then the two row
// buttons.
// A row that is not a todo's has none of the bins' buttons: its bell clears it, and a row with no
// bin buttons is seen to be a notification and no todo (the owner, 2026-11-25: "let's try removing
// both the button and its shortcut, and let's remove the delete button (and shortcut) also",
// "i need some way to tell when i'm looking at a notification and not a todo item"). A drop of
// such a row on the done or the delete bin does what it did
function _row_buttons(found) {
  const waits = found.row.getAttribute('data-waits')
  const history_item = _item(found.row.getAttribute('data-id'), { silent: true })
  return _BIN_BUTTONS.filter(b =>
    b.name == 'window'
      ? false
      : b.name in _ROW_STEP
        ? true
        : b.name == 'bell'
          ? !!found.row.querySelector('mark.waits')
          : b.name == 'history'
            ? _history_can(history_item)
            : !waits && !!found.widget.querySelector('.bin.' + b.name)
  )
}

// which list a todo belongs to by its own state ('main', 'snoozed', or 'delegated'), or null for
// an item that is no todo (by its visible tags, skipping menu items, as __render decides)
function _todo_list(item, snippet) {
  if (typeof _arrival_held == 'function' && _arrival_held(item)) return null
  if (!item?.tags_visible?.includes('#todo') || item.tags?.includes('#menu')) return null
  // (no list has a row for an item whose todo tag yields no snippet, a tag written with capitals
  // or with a suffix: it gets no buttons of a list either)
  if (!(snippet !== undefined ? snippet : _extract_todo_snippet(item))) return null
  const state = _task_state(item)
  if (_list_of(item, state) == 'delegated') return 'delegated'
  return item._global_store?._todoer?.snoozed ? 'snoozed' : 'main'
}

// the buttons for a todo whose list is not on the page, in their order: its bell where _bell rings
// for it, history where the pusher has a destination and the item is saved, the bins of its list
// (_LIST_BINS), then the two row buttons (drawn dim where the walk's sequence is empty)
function _todo_buttons(item, list = _todo_list(item)) {
  if (!list) return []
  const bins = _LIST_BINS[list]
  const rings = !!_bell(item, _task_state(item), list == 'delegated' ? 'delegated' : 'main')
  return _BIN_BUTTONS.filter(b => (b.name in _ROW_STEP ? true : b.name == 'bell' ? rings : b.name == 'history' ? _history_can(item) : bins.includes(b.name)))
}

// what the done bin logs for a todo item when no row on the page holds it: the same text
// __render builds for container._log_text (snooze time and parent prefix, then the visible
// snippet and any chat-todo question)
function _todo_log_text(item, snoozed = false) {
  const state = _task_state(item)
  const parent = state?.parent ? _parent_of(state.parent) : null
  const text = _extract_todo_snippet(item) ?? ''
  const question = text ? _row_question(item, text) : null
  const snoozed_until = snoozed ? item._global_store?._todoer?.snoozed : 0
  const first_lines =
    (snoozed_until ? (_is_someday(snoozed_until) ? 'someday' : new Date(snoozed_until).toLocaleString()) + '\n' : '') +
    (parent ? `child of ${parent}\n` : '')
  const asked = question ? _visible(question.raw) + (question.more ? ' …' : '') : ''
  const shown = text ? (_visible(text) + (asked ? ' ' + asked : '')).replace(/\s+/g, ' ') : item.name
  return (first_lines + shown).replace(/\s+/g, ' ')
}

// the mounted rows in page order, and the walk's sequence among them: every row of every mounted
// list whose item resolves, each item once (at its first place), in document order
function _row_sequence() {
  const all = []
  const seq = []
  const seen = new Set()
  for (const widget of _mounted_lists()) {
    for (const row of widget.querySelectorAll('.list .list-item-container[data-id]')) {
      const id = row.getAttribute('data-id')
      const item = id ? _item(id, { silent: true }) : null
      const ok = !!item && !seen.has(id)
      if (ok) seen.add(id)
      const entry = { row, id, item, in_seq: ok }
      all.push(entry)
      if (ok) seq.push(entry)
    }
  }
  return { all, seq }
}

// the item the walk moves to from `row` (a mounted row, or null with no row on the page) for
// `by` (1: j / down, -1: k / up), cycling over _row_sequence()'s sequence: from a row in it to
// the next/previous (wrapping at the ends), from a row outside it (an unresolvable or unmounted
// row) to the nearest after/before (wrapping past the ends), and from no row to the first/last;
// null where nothing else stands in the sequence (empty sequence, or its only item is already
// selected)
function _row_beside(row, by, walk = _row_sequence()) {
  const { all, seq } = walk
  if (!seq.length) return null
  if (!row) return (by > 0 ? seq[0] : seq[seq.length - 1]).item
  const cur_id = row.getAttribute('data-id')
  const idx = seq.findIndex(e => e.row === row || (cur_id && e.id === cur_id))
  if (idx >= 0) {
    if (seq.length < 2) return null
    if (by > 0) return (seq[idx + 1] ?? seq[0]).item
    return (seq[idx - 1] ?? seq[seq.length - 1]).item
  }
  const pos = all.findIndex(e => e.row === row)
  if (pos < 0) return (by > 0 ? seq[0] : seq[seq.length - 1]).item
  for (let i = pos + by; i >= 0 && i < all.length; i += by) {
    if (all[i].in_seq) return all[i].item
  }
  return (by > 0 ? seq[0] : seq[seq.length - 1]).item
}

// the selection moves to the next item of the walk (_row_beside, for the up and the down button):
// from the item's mounted row, or from no row on the page to the sequence's first/last; nothing
// where the walk has nowhere to go. True where it moved
function _row_step(id, by) {
  const item = id === null ? null : _item(id, { silent: true })
  if (id !== null && !item) return false
  const next = _row_beside(item ? _bin_row(item)?.row ?? null : null, by)
  if (!next) return false
  _select_item(next)
  return true
}

// the keys j and k, handed on by the app where nobody took them (window._on_key): they cycle in
// page order through _row_sequence()'s sequence of every row of every mounted list, each item
// once at its first place, wrapping at the ends (the owner, 2026-11-26: "have j/k walk ALL
// visible lines"). With no row on the page for what the box names, j selects the first row of
// the sequence and k its last. Where nothing else stands in the sequence, the key is still the
// rows' if a row is selected and goes on to any prior hook if none is. And the keys of a row's
// other buttons (_BIN_KEYS): with a listed row or off-list todo named
// by the box that has the key's button, the key is that button's press, once for a key held down;
// otherwise the key is not the rows' and goes on to whoever held the hook before. So the bins'
// keys are a todo's alone: a reply's row has its bell and no other of these buttons (_row_buttons),
// and the done key never becomes the way to clear a bell (the owner, 2026-11-25: "i don't want to
// accidentally remove an actual task row, since clearing a notification is a much lighter
// operation"). Only a plain press counts (except Shift+h, which follows the selected saved item's
// history link whenever available, whether last-change view is on or off, Shift+j/k, which
// step and select saved rows with force_other like Shift+click, repeating while held, Shift+v
// for voice chat, and Alt+v for the notification talk action on the selected saved item), and never
// while a field has the focus. True where the key was the rows'
function _on_row_key(key, e) {
  const shift_history = key == 'KeyH' && !!e?.shiftKey
  const by = !shift_history && (key == 'KeyJ' ? 1 : key == 'KeyK' ? -1 : 0)
  const bin = !shift_history && !by && Object.hasOwn(_BIN_KEYS, key) ? _BIN_KEYS[key] : null
  const dnd = !shift_history && key == 'KeyZ' // do-not-disturb switch, on every non-fixed view
  const win = !shift_history && key == 'KeyW' // the window's switch, wherever its button shows
  const talk = key == 'KeyV' && !!e?.shiftKey
  const alt_talk = key == 'KeyV' && !!e?.altKey && !e?.shiftKey
  const voice = key == 'KeyV' && !talk && !alt_talk // voice hook, wherever its button shows
  if ((!shift_history && !talk && !alt_talk && !by && !bin && !dnd && !win && !voice) || e?.metaKey || e?.ctrlKey || (!alt_talk && e?.altKey) || (!shift_history && !talk && !by && e?.shiftKey)) return false
  if ((talk || alt_talk) && e && window._todoer_talk_event === e) return true
  if (_in_field()) return false
  if (talk) {
    if (!_talk_has()) return false
    if (window._todoer_talk_naming) { if (e) window._todoer_talk_event = e; return true }
    // require box text and applied query to select the same item (like _pressed_item); with no own target, both fall back to the linked partner
    const named = _selected_item(), drafted = _selected_item(typeof MindBox != 'undefined' ? MindBox.get?.() ?? '' : '')
    if ((named?.id ?? null) !== (drafted?.id ?? null)) return false
    const kind = _talk_kind(named)
    if (kind == 'held') return false
    if (e) window._todoer_talk_event = e
    if (!e?.repeat) _talk_run(kind, named)
    return true
  }
  if (alt_talk) {
    if (!_talk_alt_ready()) return false
    // require box text and applied query to select the same item (like Shift+v and _pressed_item)
    const named = _selected_item(), drafted = _selected_item(typeof MindBox != 'undefined' ? MindBox.get?.() ?? '' : '')
    if ((named?.id ?? null) !== (drafted?.id ?? null)) return false
    const item = _talk_saved_item(named?.saved_id)
    if (!item || item.id !== named.id) return false
    if (e) window._todoer_talk_event = e
    if (!e?.repeat) _talk_notify_run(item, null, { once: true })
    return true
  }
  if (shift_history) {
    const url = _history_url(_selected_item())
    if (!url) return false
    if (!e?.repeat) window.open(url, '_blank', 'noopener,noreferrer')
    return true
  }
  if (bin) {
    const { named, found, shown } = _row_now()
    if (!shown.some(b => b.name == bin)) {
      // a silent bridge update can raise a todo's bell while no bell is drawn (off-list strip or
      // mounted row); a plain b still forwards, and refreshes what the owner sees for the next press
      if (bin == 'bell' && !e?.repeat && shown.some(b => b.name in _ROW_STEP) && !found?.row.getAttribute('data-waits') && _bell(named)) {
        if (_mounted_lists().length) _rerender_todoer_widgets()
        else _bin_buttons(named)
      }
      return false
    }
    if (!e?.repeat) _bin_press(bin, named.id)
    return true
  }
  if (dnd) {
    if (_notify_fixed_view()) return false
    if (!e?.repeat) _dnd_toggle()
    return true
  }
  if (win) {
    if (_notify_fixed_view() || (!_send_linked() && !_send_peer())) return false
    if (!e?.repeat) _send_press()
    return true
  }
  if (voice) {
    if (e && window._todoer_voice_stopped_event === e) return true
    if (window._todoer_voice) {
      if (!e?.repeat) _voice_stop()
      return true
    }
    const named = _selected_item()
    const read = named && _voice_has() ? _voice_read(named, !e?.repeat) : null
    if (!read) return false
    if (!e?.repeat) _voice_press(named, read)
    return true
  }
  const named = _selected_item()
  const found = named ? _bin_row(named) : null
  const next = _row_beside(found?.row ?? null, by)
  if (!next) return !!found // (with a row selected, nothing to go to is still the rows'; with none, it goes on)
  _select_item(next, null, false, !!e?.shiftKey && !!next.saved_id)
  return true
}

// what the rows' keys act on at this moment, as _on_row_key reads it: the selected item
// (`named`: this window's own target, else the item the linked window shows where listed here),
// its row in the first mounted list that holds it (`found`: { widget, row }, or null),
// the buttons it has (`shown`: its row's, those of a todo whose list is not on the page — with
// its bell included only when drawn for this item on the strip, so a silent arrival stays ringing
// until shown — or history alone for any other saved item when the pusher has a destination), and
// whether it is a snoozed todo (by its row's list, or by its own state where it has no row)
function _row_now() {
  const named = _selected_item()
  const found = named ? _bin_row(named) : null
  const list = named && !found ? _todo_list(named) : null
  const drawn_bell = typeof _shown_bell == 'function' && _shown_bell(named?.id) > 0
  const shown = found ? _row_buttons(found) : list ? _todo_buttons(named, list).filter(b => b.name != 'bell' || drawn_bell) : _history_can(named) ? _BIN_BUTTONS.filter(b => b.name == 'history') : []
  return { named, found, shown, snoozed: found ? !!found.widget._snoozed : list == 'snoozed' }
}

// whether the key of a button is the rows' now: the selected row has the button, or the selected
// todo whose list is not on the page has it
const _row_has = name => _row_now().shown.some(b => b.name == name)

// whether a press of the named button would be CARRIED OUT now, for the selected item: it has
// the button (_row_has: the key is the rows' then), no earlier press is still being carried out
// (_bin_press takes one at a time, and says so in the console), and the press's own action would
// not refuse it out of hand (_BIN_REFUSAL: an unsaved edit in the item's open editor for the
// four presses of _BIN_DRAFT; for a delegation also a todo that is not saved yet and a take-back
// not yet acknowledged). It reads and changes nothing: the shortcuts' menu asks it, and a press
// refuses by these same functions
function _row_can(name) {
  if (!_row_has(name) || window._todoer_bin_busy) return false
  return !(Object.hasOwn(_BIN_REFUSAL, name) && _BIN_REFUSAL[name](_selected_item()))
}

// whether j (`by` 1) or k (-1) would select another row now, as _on_row_key decides it
// (_row_beside: the walk through every row of every mounted list): from the selected row
// (`selected`), or with no row selected
function _row_goes(by, selected) {
  const found = _row_now().found
  return !!found == !!selected && !!_row_beside(found?.row ?? null, by)
}

// what the menu of the shortcuts item lists for this item (shortcuts.js: an item writes a list
// under a section's name on the window; without that item nothing reads it). Each entry's test
// says whether its key would do something now (_row_goes: there is a row to go to; _row_can: the
// press would be carried out): the menu opens on those alone. The words (`when`) say the
// standing condition: which row, of which list, an unsaved edit (delegating is
// every list's, done, delete and snooze the main and the snoozed list's, taking back the
// delegated list's: the lists' bins). They leave out the one
// that passes by itself: while an earlier press on a row is still being carried out (its
// dialog open, a delegation under way) no other button's key is carried out
const _ROW_SAVED = ', with no unsaved edit in it'
const _ROW_SHORTCUTS = [
  { keys: 'j', does: 'the next row', when: 'a row is selected: through every list on the page, round and round', active: () => _row_goes(1, true) },
  { keys: 'j', does: 'the first row', when: 'no row is selected: of the lists on the page', active: () => _row_goes(1, false) },
  { keys: 'k', does: 'the previous row', when: 'a row is selected: through every list on the page, round and round', active: () => _row_goes(-1, true) },
  { keys: 'k', does: 'the last row', when: 'no row is selected: of the lists on the page', active: () => _row_goes(-1, false) },
  { keys: 'Shift+j', does: 'the next row in the other window', when: 'another window of the app is open, and the next or first row is saved (links if needed)', active: () => typeof _send_can_open_other == 'function' && _send_can_open_other() && !!_row_beside(_row_now().found?.row ?? null, 1)?.saved_id },
  { keys: 'Shift+k', does: 'the previous row in the other window', when: 'another window of the app is open, and the previous or last row is saved (links if needed)', active: () => typeof _send_can_open_other == 'function' && _send_can_open_other() && !!_row_beside(_row_now().found?.row ?? null, -1)?.saved_id },
  { keys: 'a', does: 'delegate to the agent', when: 'a todo is selected' + _ROW_SAVED, active: () => _row_can('agent') },
  { keys: 'd', does: 'done', when: 'a todo of the main or the snoozed list is selected' + _ROW_SAVED, active: () => _row_can('done') },
  { keys: 's', does: 'snooze', when: 'a todo of the main list is selected', active: () => _row_can('snooze') && !_row_now().snoozed },
  { keys: 's', does: 'unsnooze', when: 'a snoozed todo is selected', active: () => _row_can('snooze') && _row_now().snoozed },
  { keys: 'x', does: 'delete, after a question', when: 'a todo of the main or the snoozed list is selected' + _ROW_SAVED, active: () => _row_can('cancel') },
  { keys: 'b', does: 'clear the bell', when: 'a row or todo with a bell is selected', active: () => _row_can('bell') },
  ...(_last_change_can()
    ? [
        { keys: 'h', does: 'show last change', when: 'a saved item is selected, and last change is off', active: () => _last_change_can() && !window._todoer_last_change && _row_can('history') },
        { keys: 'h', does: 'hide last change', when: 'a saved item is selected, and last change is on', active: () => _last_change_can() && !!window._todoer_last_change && _row_can('history') },
      ]
    : [
        { keys: 'h', does: 'open item history', when: 'a saved item is selected, and the pusher has a destination', active: () => _row_can('history') },
      ]),
  { keys: 'Shift+h', does: 'open item history', when: 'a saved item is selected, and the pusher has a destination', active: () => !!_history_url(_selected_item()) },
  { keys: 'u', does: 'take back from the agent', when: 'a delegated todo is selected' + _ROW_SAVED, active: () => _row_can('owner') },
  { keys: 'v', does: 'start voice', when: 'a voice function is set, the selected item has a spoken inert section, and voice is off', active: () => _voice_can(_selected_item()) && !window._todoer_voice },
  { keys: 'v', does: 'stop voice', when: 'voice is on', active: () => typeof window != 'undefined' && !!window._todoer_voice },
  { keys: 'Shift+v', does: 'talk in this chat', when: 'a voice chat function is set and the selected item is a saved, uniquely named item that accepts a child chat', active: () => _talk_has() && _talk_kind(_selected_item()) == 'follow' },
  { keys: 'Shift+v', does: 'name this item, then talk', when: 'a voice chat function and item naming are set and the selected item is a saved chat or todo without a unique name', active: () => _talk_has() && _talk_kind(_selected_item()) == 'name' },
  { keys: 'Shift+v', does: 'start a new voice chat', when: 'a voice chat function is set and no chatty item is selected', active: () => _talk_has() && _talk_kind(_selected_item()) == 'new' },
  { keys: 'Alt+v', does: 'talk about this item in this chat', when: 'a background-text voice chat function is set on a writable view and the selected item is a saved, uniquely named item that accepts a child chat', active: () => _talk_alt_kind(_talk_alt_target()) == 'follow' },
  { keys: 'Alt+v', does: 'name this item, then talk about it', when: 'a background-text voice chat function and silent item naming are set on a writable view and the selected item is a saved chat or todo without a unique name', active: () => _talk_alt_kind(_talk_alt_target()) == 'name' },
  { keys: 'Alt+v', does: 'start a new voice chat about this item', when: 'a background-text voice chat function is set on a writable view and another saved item is selected', active: () => _talk_alt_kind(_talk_alt_target()) == 'new' },
  // (do-not-disturb key, as _on_row_key and _dnd_toggle decide it: no row need be selected)
  { keys: 'z', does: 'turn on do not disturb', when: 'do not disturb is off', active: () => !_notify_fixed_view() && !_dnd_on() },
  { keys: 'z', does: 'turn off do not disturb', when: 'do not disturb is on', active: () => !_notify_fixed_view() && _dnd_on() },
  // (the window's key, as _on_row_key and _send_press decide it: no row need be selected)
  { keys: 'w', does: 'link with the other window', when: 'another window of the app is open, and this window is not linked', active: () => !_send_linked() && !!_send_peer() },
  { keys: 'w', does: 'unlink from the other window', when: 'this window is linked with the other window', active: () => _send_linked() },
]

// takes the app's key hook for the rows' keys, once per evaluation of this item; a key that is
// not the rows' goes on to whoever held the hook before
function _row_keys() {
  if (typeof window == 'undefined') return
  ;(window._shortcuts ??= {}).todoer = _ROW_SHORTCUTS // (what the shortcuts item's menu lists for this item)
  if (typeof _voice_ready == 'function') window._voice_ready = _voice_ready
  if (typeof _voice_press_key == 'function') window._voice_press = _voice_press_key
  if (typeof _voice_section_for == 'function') { if (typeof _voice_drawn == 'function') _voice_section_for.visible = _voice_drawn; window._voice_section = _voice_section_for }
  if (typeof _talk_target == 'function') window._voice_talk_target = _talk_target
  if (typeof _talk_name == 'function') window._voice_talk_name = _talk_name
  if (typeof _talk_goto == 'function') window._voice_talk_goto = _talk_goto
  if (typeof _talk_selected == 'function') window._voice_talk_selected = _talk_selected
  if (typeof _talk_ensure_name == 'function') window._voice_talk_ensure_name = _talk_ensure_name
  if (typeof _talk_child_header == 'function') window._voice_talk_child_header = _talk_child_header
  if (window._on_key?._todoer_keys === _on_row_key) return
  const before = window._on_key?._todoer_keys ? window._on_key._todoer_before : window._on_key
  const hook = (key, e) => (_on_row_key(key, e) ? void e?.preventDefault?.() : typeof before == 'function' ? before(key, e) : undefined)
  hook._todoer_keys = _on_row_key
  hook._todoer_before = before
  window._on_key = hook
}

// the item of the row that follows the given place in a list, else of the one before it: what
// the box names once the row that stood there has left the list
function _next_listed(list, index) {
  const row = list?.children?.[index] ?? list?.children?.[index - 1]
  const id = row?.getAttribute?.('data-id')
  return id ? _item(id, { silent: true }) : null
}

// the ids of the rows that follow the given place in a list, in their order, then of the rows
// before it, the nearest first: what a deletion's _select_next chooses from. A deletion can take
// the following rows with it (an item's subtree, at the app's own question: the todo's chat
// listed after it), and the box then names the first of these whose item is still there
function _next_rows(list, index) {
  const rows = [...(list?.children ?? [])]
  return [...rows.slice(index), ...rows.slice(0, index).reverse()].map(row => row?.getAttribute?.('data-id')).filter(Boolean)
}

// what the box says and the item it selects, as _select_next compares them over a wait
function _selection_now() {
  return { said: MindBox.get(), sel: _selected_item(undefined, { mounted: false })?.id ?? null }
}

// after an action that took an item out of its list (a press of a bin's button or its key; no
// longer a drop of a row on a bin), the box names the item that followed it, so that the next
// action is one press away (the owner, 2026-11-24: "when i take an action (via drag or button) on
// a todoer item, select the next one"; 2026-12-07: "restrict todoer auto-advance to keyboard
// shortcuts since selecting another item after a mouse gesture on the widget can be too
// disruptive", then "i think both taps and clicks on the tool bar can still advance. i was only
// worried about gestures directly on the todoer widget."). `outcome` is the action's own result
// or a promise of it, and only
// true counts: a refusal, a declined question and a row that stays where it is change nothing.
// The selection is the gesture's own: its intent is taken here, at the gesture, and carried over
// the action's wait (the app's window._carry_input, as _carried_write does for a delegation's
// write). Made after a wait without it, the selection came from no input, and the app wrote it
// over the history's entry in place of a step of its own, so that Back passed the item over.
// For an awaited action (`outcome` is a thenable: delegation, take-back, snooze picker), what the
// box says is read here too, at the gesture: where the box says something else when the wait ends,
// its owner has gone on meanwhile, and that selection stays (the review, 2026-11-24: with a
// delegation held, Up selected another row, and the selection then jumped). Synchronous outcomes
// (delete, complete, unsnooze, reply bell) have no wait for the owner to navigate during, and
// Svelte flushes deleteItem's own clearing of editorText to MindBox.elem.value in a microtask
// ahead of Promise.resolve(outcome).then(...).
// A deletion that waits for the app's own question (_delete_listed) is compared as the page stood
// when the question was ANSWERED (`answered`, which the app's call fills at the answer, before it
// looks anything up or deletes):
// the deletion itself changes what the box says (the app clears it, or backs up to the item
// above), so the page afterwards tells nothing, while a Back or a notification's click during the
// question is the owner's and stays (the review, 2026-11-30).
// `next` is the item to select, or for a deletion the ids to choose from (_next_rows): the first
// whose item is still there, since a subtree's deletion can take the following rows with it
// `clear`: true (local) or 'remote' (linked) when `origin`'s next completed render is empty
// `mark`: request and link snapshot taken in _bin_press; any change drops the follow-up
function _select_next(next, outcome, answered = outcome?._answered, clear = false, origin = null, clear_id = null, mark = null) {
  const same_mark = () => {
    if (!mark) return true
    const windows = typeof window != 'undefined' ? window._todoer_windows : null
    if (windows !== mark.windows) return false
    if ((windows?.n ?? 0) !== mark.n) return false
    if ((windows?.ask_link ?? 0) !== mark.ask_link) return false
    const link = typeof _send_link == 'function' ? _send_link(windows) : null
    if (!mark.link) return !link
    if (typeof _send_same_link == 'function') return _send_same_link(mark.link, link)
    return !!link && mark.link.id === link.id && mark.link.since === link.since
  }
  const run = (item, no_other) => {
    if (!same_mark()) return
    if (item) {
      if (no_other) _select_item(item, undefined, false, false, true)
      else _select_item(item)
      return
    }
    const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
    const top = (typeof window != 'undefined' ? window._page_top?.() : null) ?? document.querySelector('.header')?.offsetTop ?? 0
    if (clear == 'remote') {
      if (scroller.scrollTop > top && typeof _hold_scroll == 'function') {
        _hold_scroll(scroller.scrollTop)
      }
      const cid = typeof clear_id == 'function' ? clear_id(answered) : clear_id
      if (cid && !window._todoer_windows?.hidden && typeof _send_ask == 'function') {
        _send_ask(cid, { query: '', clear: true })
      }
      return
    }
    const active = document.activeElement
    if (active && active !== MindBox.elem && (active.isContentEditable || ['TEXTAREA', 'INPUT', 'SELECT'].includes(active.tagName))) return
    MindBox.clear()
    window._todoer_windows?.hold?.()
    if (typeof _announce_jump == 'function') _announce_jump()
    if (typeof _scroll_to == 'function') _scroll_to(top)
    else scroller.scrollTo(0, top)
  }
  const carried = typeof window._carry_input == 'function' ? window._carry_input(run) : run
  const waited = typeof outcome?.then == 'function'
  const before = waited ? _selection_now() : null
  return Promise.resolve(outcome)
    .catch(() => false)
    .then(ok => {
      if (ok !== true) return ok
      const after = !waited ? null : answered?.said !== undefined ? answered : _selection_now()
      const same = !waited || (after.said === before.said && after.sel === before.sel)
      if (!same) return ok
      if (!same_mark()) return ok
      const ids = Array.isArray(next) ? next : next ? [next.id] : []
      let defer = false
      let timer = null
      let seen = null
      let yielded = false
      const has_timer = typeof setTimeout == 'function'
      const choose = members => {
        let item = null
        for (const id of ids) {
          if (members && !members.has(id)) continue
          const found = _item(id, { silent: true })
          if (found) {
            item = found
            break
          }
        }
        if (item) carried(item, defer)
        else if (clear && (!members || !members.size)) carried(null)
      }
      if (!origin) {
        choose(null)
        return ok
      }
      const target = () => {
        const mounted = _mounted_lists()
        if (mounted.includes(origin)) return origin
        if (origin.id) return mounted.find(w => w.id == origin.id) || null
        return null
      }
      const first = target()
      if (!first) return ok
      const at = _selection_now()
      const live = () => {
        if (!same_mark()) return null
        const cur = target()
        if (!cur) return null
        const now = _selection_now()
        if (now.said !== at.said || now.sel !== at.sel) return null
        return cur
      }
      const disarm = () => {
        if (timer != null && typeof clearTimeout == 'function') clearTimeout(timer)
        timer = null
        if (window._todoer_after_render === on_render) window._todoer_after_render = null
      }
      const fallback_redraw = cur => {
        try {
          if (typeof _rerender_todoer_widgets == 'function') _rerender_todoer_widgets(cur)
        } catch {
          disarm()
          return
        }
        if (window._todoer_after_render !== on_render) return
        if (timer != null) return
        const loading = typeof _todoer != 'undefined' && _todoer.store?.loading
        if (!target()?._renderOwed && !loading) disarm()
      }
      const wait_for_queued_changes = () => {
        yielded = true
        defer = true
        seen = null
        timer = setTimeout(() => {
          timer = null
          const cur = window._todoer_after_render === on_render ? live() : null
          if (!cur) {
            disarm()
            return
          }
          if (cur._renderOwed) {
            seen = null
            return
          }
          if (seen && seen[0] === cur) {
            const members = seen[1]
            disarm()
            choose(members)
            return
          }
          fallback_redraw(cur)
        })
      }
      const on_render = (widget, members) => {
        const cur = live()
        if (!cur) {
          disarm()
          return
        }
        if (widget !== cur) return
        if (members === null) {
          disarm()
          return
        }
        if (timer != null) {
          seen = [cur, members]
          return
        }
        if (!yielded && clear && members && !members.size && has_timer) {
          wait_for_queued_changes()
          return
        }
        disarm()
        choose(members)
      }
      window._todoer_after_render = on_render
      if (!ids.length && clear && has_timer) {
        wait_for_queued_changes()
      } else {
        fallback_redraw(first)
        defer = true
      }
      return ok
    })
}

// the item a button was drawn for, where it is still the selected item at the press (own target
// or linked-window selection). The buttons are drawn when the app reports a search, which for a
// name typed into the box is half a second after the typing: until then the buttons on the page
// are those of the item selected before, and a press on them is not taken, and says so (the
// review, 2026-11-24: Done completed the earlier item). When `id` is null (drawn with no item
// selected), returns true while no item is selected and null with a warning once one is. Null
// where another item or none is selected
function _pressed_item(name, id) {
  const named = _selected_item(MindBox.get())
  if (id === null ? !named : id != null && named?.id === id) return named ?? true
  console.warn(`todoer: the press on "${name}" was not taken: the box ${named ? (id === null ? 'names an item now' : 'names another item now') : 'no longer names its item'}`)
  return null
}

// a button's press: the action for the item as its row stands now (the row may have gone, or
// moved to another list, since the buttons were drawn), one at a time: a second press while the
// first's dialog or save is open does nothing
function _bin_press(name, id, bell_count, done_opts) {
  // a press that is not taken says so in the console: nothing else would tell its owner
  if (window._todoer_bin_busy) return void console.warn(`todoer: the press on "${name}" was not taken: an earlier press is still being carried out`)
  const item = _pressed_item(name, id)
  if (!item) return
  const found = _bin_row(item)
  if (found && !found.row.classList?.contains('selected') && !_window_target()) {
    if (!(typeof _send_sync_shown == 'function' && _send_sync_shown(window._todoer_windows))) _sync_marks(item)
    _bin_buttons(item)
    return
  }
  const list = found ? null : _todo_list(item)
  if (!found && !list && name != 'history') return void console.warn(`todoer: the press on "${name}" was not taken: its item is in no list`)
  if (!found && name != 'history' && !_todo_buttons(item, list).some(b => b.name == name))
    return void console.warn(`todoer: the press on "${name}" was not taken: its list has no "${name}" button now`)
  window._todoer_bin_busy = true
  window._todoer_after_render = null
  const windows = typeof window != 'undefined' ? window._todoer_windows : null
  const mark = {
    windows,
    n: windows?.n ?? 0,
    ask_link: windows?.ask_link ?? 0,
    link: typeof _send_link == 'function' ? _send_link(windows) : null,
  }
  // the row that follows is selected after a press that takes the row out of its list, and only
  // then (the owner, 2026-11-24: "it should only advance if the action removes the row"). The
  // bell's press removes a reply's row (it waits by its bell alone) and leaves a todo's row
  // where it is, selected; a delegation asked again from the delegated list leaves its row in
  // that list (the review, 2026-11-24); and with no row on the page there is nothing to follow
  const rows = found ? [...(found.row.parentElement?.children ?? [])] : []
  const stays = !found || name == 'history' || (name == 'bell' && !found.row.getAttribute('data-waits')) || (name == 'agent' && !!found.widget._delegated)
  const next = stays ? null : (name == 'cancel' ? _next_rows : _next_listed)({ children: rows.filter(row => row != found.row) }, rows.indexOf(found.row))
  const clear = stays ? false : typeof _window_target != 'function' || _window_target(MindBox.get()) ? true : 'remote'
  const item_id = item.id, saved_id = item.saved_id ?? null
  const clear_id = clear == 'remote' ? a => _item(item_id, { silent: true })?.saved_id || a?.saved_id || saved_id : null
  if (name == 'bell' && bell_count == null && typeof _shown_bell == 'function') bell_count = _shown_bell(item.id)
  let acted
  try {
    acted = _bin_act(name, item, found?.row ?? null, found ? !!found.widget._snoozed : list == 'snoozed', bell_count, done_opts) // within the press: a delegation reads the gesture
  } finally {
    acted = _select_next(next, acted, undefined, clear, stays ? null : found.widget, clear_id, mark).then(() => {
      window._todoer_bin_busy = false
      if (!found || name == 'bell' || name == 'history') _bin_buttons(_selected_item())
    })
  }
  return acted // settles when the press's work is done: the button that took it stays lit until then
}

// what a drop of the item's row on the named bin does (the list's onEnd in __render), without a
// row to move: nothing is put back after a refusal, and the list is drawn again by the item's
// own change. `row` is the row the list shows for the item (or null when the todo's list is not
// on the page, in which case the bell and log text come from the item itself) and `snoozed`
// whether its list is the snoozed one. A row that is not a todo's has the done and the delete
// bin alone, as its drop. The bell's press clears only a count that was drawn for the todo (its
// row's own bell or the strip's _shown_bell record): where no count was drawn, it clears nothing
// and lets _bin_press redraw the strip so a newly arrived bell stays ringing for the next press;
// a reply or agent-written item's row (data-waits) clicks its row's own bell as before
function _bin_act(name, item, row, snoozed, bell_count, opts) {
  if (name == 'bell') {
    if (row) {
      const bell = row.querySelector('mark.waits')
      if (!bell) return false
      const count = bell_count > 0 ? bell_count : bell._came_up ?? 0
      if (row.getAttribute('data-waits') || !(count > 0) || (bell._came_up ?? _task_state(item)?.surfaced) === count) {
        bell.click()
        return true
      }
      const state = _task_state(item)
      if (!_bell(item, state)) return false
      if (!_clear_bell(item, Math.min(count, state.surfaced))) return false
      _rerender_todoer_widgets()
      return true
    }
    if (!(bell_count > 0)) return false
    const state = _task_state(item)
    if (!_bell(item, state)) return false
    if (!_clear_bell(item, Math.min(bell_count, state.surfaced))) return false
    _rerender_todoer_widgets()
    return true
  }
  if (name == 'history') {
    if (_last_change_can()) {
      if (!item?.saved_id) return false
      const next = !window._todoer_last_change
      const linked = typeof _send_linked == 'function' && _send_linked()
      const own = linked && typeof _window_target == 'function' && !_window_target() ? null : item
      if (!own && linked) {
        _send_last_change(next)
        window._show_last_change(null)
        return true
      }
      if (next) {
        window._todoer_last_change = true
        const shown = window._show_last_change(own.id, { history_url: _history_url(own), on_close: _last_change_off })
        if (shown) {
          if (typeof _prefetch_last_change == 'function') _prefetch_last_change()
          _send_last_change(true)
          return true
        }
        window._todoer_last_change = false
      } else {
        window._todoer_lc_rows = null
        _send_last_change(false)
        window._show_last_change(null)
        return true
      }
    }
    const url = _history_url(item)
    if (!url) return false
    window.open(url)
    return true
  }
  if (row?.getAttribute('data-waits')) {
    if (name == 'cancel') return _delete_listed(item, true)
    if (name != 'done' || !_clear_waiting(item, row.getAttribute('data-wait-key'))) return false
    _rerender_todoer_widgets() // the row goes, as after its bell's click (a drop takes the row out itself)
    return true
  }
  if (name == 'agent') return _delegate(item)
  if (name == 'owner') return _takeback(item)
  // (a button's press always asks: by itself the app asks only for an item with a name of its
  // own, and a todo that has none, as `/todo buy milk` makes one, went at one tap; the review,
  // 2026-11-24. A drop on the delete bin asks as the app asks, as it always has)
  if (name == 'cancel') return _delete_listed(item, true)
  if (name == 'done') return _complete_todo(item, row ? row._log_text : _todo_log_text(item, snoozed), opts)
  if (name != 'snooze') return false
  if (snoozed) {
    _unsnooze(item, true, { wake: 'owner' }) // out of the snoozed list, as the owner's own drag
    return true
  }
  const id = item?.id
  return _snooze_dialog(item).then(answer =>
    answer?.wait ? _dnd_wait(id) : is_number(answer?.time) ? (_snooze(item, answer), true) : false
  )
}

// whether the item's open editor holds text that is not saved: what a write into the item, or
// its deletion, would lose. The app's own test for unsaved changes compares the same two texts,
// each without the zero-width spaces its editor adds (index.svelte, unsaved). An editor that
// cannot be read counts as holding a draft
function _draft(item) {
  if (!item.editing) return false
  const textarea = item.elem?.querySelector('textarea')
  const bare = text => String(text ?? '').split(String.fromCharCode(0x200b)).join('')
  return !textarea || bare(textarea.value) != bare(item.text)
}

// the presses that such a draft refuses, each with the word its refusal says (_draft_word): they
// write into the item's text, or delete it. A snooze, an unsnooze and the clearing of a bell
// leave the text alone and are carried out over a draft. One table for the refusals and for
// what the shortcuts' menu lists (_row_can), so that the two cannot say different things
const _BIN_DRAFT = { agent: 'delegate', done: 'complete', cancel: 'delete', owner: 'take back' }

// the word for an action refused because of such a draft, or null where there is none (the
// owner, 2026-11-24: refused only when what is typed differs from what is saved)
function _draft_word(item, what) {
  return _draft(item) ? `can not ${what} ${item.name} with unsaved changes: save or cancel your edit first` : null
}

// deletes the item of a row (a drop on the delete bin, a press on the delete button or its key),
// unless its open editor holds a draft; `sure` asks the app's question whatever the item (a row
// that is not a todo's, and every press of the button). An item with items under it gets the
// app's own question about them, the one its shortcut asks (the item alone, its subtree, or
// nothing), through the app's delete_asking (the owner, 2026-11-30: the list's deletion "does not
// ask about children that would be left behind and suggest deleting subtree"); an app without it
// deletes as before, the one item. True where the item was deleted: at once, or as a promise
// where the app asks about the items under it. That promise carries `_answered`, the selection
// as it stood when the question was answered: the app calls back at each answer that asks for a
// deletion, before it looks anything up, and the last such answer is the one that deleted
function _delete_listed(item, sure = false) {
  const word = _delete_refusal(item)
  if (word) {
    alert(word)
    return false
  }
  const confirm = sure ? [true] : []
  if (typeof item.delete_asking != 'function') return item.delete(...confirm) === true
  const id = item.id, answered = {}
  const deleted = item.delete_asking(sure ? true : undefined, () => void Object.assign(answered, _selection_now(), { saved_id: _item(id, { silent: true })?.saved_id || answered.saved_id || null }))
  return typeof deleted?.then == 'function' ? Object.assign(deleted.then(went => went === true), { _answered: answered }) : deleted === true
}

// what follows a drop on the delete bin: the dropped row goes `back` where the item did not go
// (refused, declined). At once, as it always was, or once the app's question about the items under
// the item is answered
function _after_delete(outcome, back) {
  if (typeof outcome?.then != 'function') return void (outcome || back())
  Promise.resolve(outcome.then(went => void (went || back()))).catch(() => {})
}

// shows the piece of their own where it has buttons and room at the lower left: all of the edge
// without the key buttons, and none where their glass spans the window (a phone, a narrow
// window) or stands in the way. Where the extra buttons tip the bar past the room, drop talk
// first while off (then voice, dnd, history) so the released controls stay visible; while a call is on
// for the selected item, drop talk, dnd, history, then voice, and stop the call if voice or bar hides
function _bin_buttons_room() {
  const piece = document.querySelector('.todoer-bin-buttons')
  if (!piece) return void _voice_check_strip(true)
  const talk = piece.querySelector('button.talk')
  const voice = piece.querySelector('button.voice')
  const dnd = piece.querySelector('button.dnd')
  const history = piece.querySelector('button.history')
  if (talk) talk.hidden = false
  if (voice) voice.hidden = false
  if (dnd) dnd.hidden = false
  if (history) history.hidden = false
  piece.hidden = !piece.childElementCount
  if (piece.hidden) { if (typeof window != 'undefined' && window._todoer_voice && !_voice_owns_controls()) _voice_stop(true); return }
  const glass = document.querySelector('.key-buttons-bg:not([hidden])')
  const taken = !glass ? 0 : glass.classList.contains('split') ? (glass.querySelector('.key-buttons-bg-pane')?.getBoundingClientRect().width ?? 0) : Infinity
  const room = window.innerWidth - taken
  let fits = piece.getBoundingClientRect().width <= room
  let shown = piece.childElementCount
  for (const b of _voice_on(_selected_item()) ? [talk, dnd, history, voice] : [talk, voice, dnd, history]) {
    if (fits || !b || shown <= 1) continue
    b.hidden = true
    shown--
    fits = piece.getBoundingClientRect().width <= room
  }
  piece.hidden = !fits
  if (typeof window != 'undefined' && window._todoer_voice && !_voice_owns_controls() && (piece.hidden || !voice || voice.hidden)) _voice_stop(true)
}

// start the unsnooze sweep on welcome, and run it again at once when the page shows or hides,
// gains focus or goes online: a return finds a todo whose time passed meanwhile back without
// waiting for the tick (a held sweep stays held: _held observes the gap first), and a hide
// trades the visible delay pending (up to a minute, the one timer the hidden cap does not bound)
// for a hidden one on a new chain: left pending, a delay set by a visible tick just before the
// hide could fall due just as Chrome's intensive throttling starts (a minute after the hide) and
// wait for the next point of its minute grid, one gap of about 120 s and a needless hold (the
// review of 2026-10-23); the listeners once per page (an update of this item re-evaluates the
// script; the first evaluation's keep working), as _start_notifier's
function _on_welcome() {
  _start_sweep()
  // for a group todo's own link (see snooze_group): a press says what it did, in the app's message box
  // (an unknown name has had its alert)
  window._snooze_group = name => {
    const done = _snooze_group_todos(name)
    if (done) _modal_alert(_snooze_group_message(done))
  }
  if (typeof _voice_ready == 'function') window._voice_ready = _voice_ready
  if (typeof _voice_press_key == 'function') window._voice_press = _voice_press_key
  if (typeof _voice_section_for == 'function') { if (typeof _voice_drawn == 'function') _voice_section_for.visible = _voice_drawn; window._voice_section = _voice_section_for }
  if (typeof _talk_target == 'function') window._voice_talk_target = _talk_target
  if (typeof _talk_name == 'function') window._voice_talk_name = _talk_name
  if (typeof _talk_goto == 'function') window._voice_talk_goto = _talk_goto
  if (typeof _talk_selected == 'function') window._voice_talk_selected = _talk_selected
  if (typeof _talk_ensure_name == 'function') window._voice_talk_ensure_name = _talk_ensure_name
  if (typeof _talk_child_header == 'function') window._voice_talk_child_header = _talk_child_header
  if (!window._todoer_bin_buttons) {
    window._todoer_bin_buttons = true
    window.addEventListener('resize', () => void _bin_buttons_room())
  }
  // once for a turn's burst of running changes, at its end (as the #vault item's sparkle does)
  if (!window._todoer_running) {
    window._todoer_running = true
    let queued = false
    window.addEventListener('mindpage-running-change', () => {
      if (queued) return
      queued = true
      Promise.resolve().then(() => {
        queued = false
        _busy_marks()
      })
    })
  }
  if (!window._todoer_sweeper) {
    window._todoer_sweeper = true
    document.addEventListener('visibilitychange', () => void _start_sweep())
    window.addEventListener('focus', () => void _start_sweep())
    window.addEventListener('online', () => void _start_sweep())
  }
  _start_notifier()
  if (typeof _watch_list_visibility == 'function') document.querySelectorAll('.todoer-widget').forEach(_watch_list_visibility)
  if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
  if (typeof _sync_item_meta == 'function') _sync_item_meta()
}

// the sweep's task, dispatched now: the app's dispatch_task replaces a pending tick of the same
// name and serializes the runs (one in progress finishes first), so a second sweep never runs
// beside it; each run returns the delay to the next (see _sweep_delay)
function _start_sweep() {
  _todoer.dispatch_task('unsnooze', _sweep, 0, SWEEP_PERIOD_MS)
}

// unsnoozes a snoozed todo whose bell rings, under the sweep's own rules (_sweep_step): called
// from _on_global_store_change as soon as this tab observes a ringing bell, and from _sweep
// (passing its pass's step) for one that already stands snoozed with a bell. While a remote
// snapshot is applying, the app holds window._server_current false until the snapshot's lease
// seals (a microtask later), so a direct call that waits there kicks _start_sweep() for the next
// turn once the live signal rises (still gated by _sweep_step). Clears the reminder flag in the
// same store save (`manual = true`) so an early bell-triggered unsnooze within UNSNOOZE_SKEW_MS
// of the deadline never emits an unsnoozed reminder over the actionable notification
function _unsnooze_for_bell(item, step = null) {
  if (!item?._global_store?._todoer?.snoozed) return false
  if (!(item.tags_visible ?? item.tags)?.includes('#todo')) return false
  if (!_bell(item)) return false
  const direct = step == null
  step ??= _sweep_step({ primary: _primary, confirmed: _corpus_current(window), online: navigator.onLine, held: _held() })
  if (step != 'sweep') {
    if (direct && step == 'wait' && !_corpus_current(window)) _start_sweep()
    return false
  }
  _unsnooze(item, true)
  return true
}

// one tick of the unsnooze sweep: every todo whose snooze time passed, or whose bell rings, is
// unsnoozed when the step allows it (_sweep_step), its unsnooze observed at once (the reminder,
// _notify_change: the store's own hook runs from the store's save task, which a throttled hidden
// page runs up to a minute later, 60 s measured; the records keep it to one; a throw of it is
// logged, so that it neither stops the pass, leaving the later due todos snoozed, nor ends the
// task, as the app's dispatch_task ends a task whose function throws), and the delay to the next
// tick is returned, from the clock reading the pass decided by: a second reading after the pass
// saw a time this tick woke a millisecond early for as past and slept to the next minute (60 s late)
function _sweep() {
  const step = _sweep_step({ primary: _primary, confirmed: _corpus_current(window), online: navigator.onLine, held: _held() })
  const now = Date.now()
  if (_todoer.store.badge_held && now >= (_todoer.store.hold_until ?? 0)) {
    _todoer.store.badge_held = false
    _badge_schedule()
  }
  const snoozes = [] // the snooze times left
  each(_items(), item => {
    const snoozed = item._global_store?._todoer?.snoozed
    if (!snoozed) return
    const due = step == 'sweep' && now >= snoozed
    if ((due && (_unsnooze(item, false, { wake: 'timer' }), true)) || _unsnooze_for_bell(item, step)) {
      try {
        _notify_change(item)
      } catch (e) {
        console.error(`todoer: unsnooze reminder failed for ${item.name}: ${e?.message ?? e}`)
      }
    } else snoozes.push(snoozed)
  })
  return _sweep_delay({ now, snoozes, hold_until: _todoer.store.hold_until, hidden: document.visibilityState == 'hidden' })
}


// ---- tasks (design notes/design/mind_task_agents.md, 2.2 and 2.3) -------------------------

// the task projection the bridge writes into the item's store, or null for a todo the bridge
// never held ({held, reason, epoch, rev, updated, worktree, phase, acked}); `worktree` is the
// worktree of the task's proposal: the bridge's own, or an agent's own that its hand-back named
function _task_state(item) {
  const state = item._global_store?._agent?.state
  return state && typeof state == 'object' ? state : null
}

// this tab's pending commands by item id ({id, kind, at?}): the overlay from the enqueue until the
// bridge's `acked` names the id (a stale, refused, or invalidated disposition clears it too)
const _pending_commands = () => (_todoer.store.pending ??= {})
const SAVE_WAIT_MS = 30_000 // /delegate text waits this long for the created todo's save
const SAVE_POLL_MS = 250 // polled as the widget's detect_save task polls
const ARRIVAL_HOLD_MS = 2000 // tab-local grace period before showing a newly received bridge-delegated todo without a task record yet

// tab-local arrival hold for newly received bridge-composed delegated todos: while a remote
// `#todo [delegated] ` item tagged `#_agent/vault` has no task record, no local pending command
// and no `_todoer` metadata yet, keep it out of both lists for up to ARRIVAL_HOLD_MS (2 s) so it
// does not flash in main before its `global_store_<id>` arrives. Seeded at welcome in
// `_start_notifier`; absent = unseen, `0` = known/retired, `{ until }` = waiting (entry identity
// guards the single wake timer). Never persisted, never renewed, and never infers actions or
// ownership from text
function _arrival_retire(id) {
  const seen = _todoer?.store?.arrival_seen
  if (!seen || id == null) return false
  const had_wait = !!seen.get(id)
  seen.set(id, 0)
  return had_wait
}
function _arrival_forget(id) {
  _todoer?.store?.arrival_seen?.delete(id)
}
function _arrival_matches(item) {
  if (!item?.tags_visible?.includes('#todo') || item.tags?.includes('#menu')) return false
  if (typeof item.text != 'string' || !item.text.startsWith('#todo [delegated] ')) return false
  if (!item.tags_raw?.includes('#_agent/vault')) return false
  if (_task_state(item) || _pending_commands()[item.id] || item._global_store?._todoer != null) return false
  return true
}
function _arrival_held(item, remote) {
  const seen = _todoer?.store?.arrival_seen
  if (!seen || !item?.id) return false
  const id = item.id
  if (remote === false) {
    seen.set(id, 0)
    return false
  }
  if (seen.has(id)) {
    const entry = seen.get(id)
    if (!entry) return false
    if (!_arrival_matches(item)) {
      seen.set(id, 0)
      return false
    }
    return Date.now() < entry.until
  }
  if (
    (typeof window != 'undefined' && window._readonly) ||
    (typeof _notify_fixed_view == 'function' && _notify_fixed_view()) ||
    item.saved_id == null ||
    item.saved_id === '' ||
    item.id !== item.saved_id ||
    !_arrival_matches(item)
  ) {
    seen.set(id, 0)
    return false
  }
  const entry = { until: Date.now() + ARRIVAL_HOLD_MS }
  seen.set(id, entry)
  const wake = () => {
    if (_todoer?.store?.arrival_seen !== seen || seen.get(id) !== entry) return
    const rem = entry.until - Date.now()
    if (rem > 0) return void setTimeout(wake, rem)
    if (!_item(id, { silent: true })) return void seen.delete(id)
    seen.set(id, 0)
    _rerender_todoer_widgets()
    _badge_schedule()
  }
  setTimeout(wake, ARRIVAL_HOLD_MS)
  return true
}

// where a todo belongs (design 2.2; projects: the vault's notes/design/mind_project_agent.md 2.4
// and 4): the pending command first (a take-back puts the item in the main list, a delegate in
// the delegated list); then an agent-held item: a PROJECT asking (`question`), blocked or out of
// budget goes to the main list (the owner must act while its work continues), else delegated;
// then an owner-held item: a project's bound child (`parent`) stays in the delegated list (its
// parent decides), else main
function _task_list(state, pending, parent_state = null) {
  if (pending && !state?.acked?.[pending.id]) return pending.kind == 'takeback' ? 'main' : 'delegated'
  if (state?.held == 'agent') return state.project && ['question', 'blocked', 'budget'].includes(state.reason) ? 'main' : 'delegated'
  if (!state?.parent) return 'main'
  // a bound child (the vault's project design 2.9): its parent decides on it, so it sits in the
  // delegated list, EXCEPT in the two states only the owner can resolve: a proposal on a project
  // without a standing /land (the owner accepts it on the child), and blocked after a FINAL
  // refusal of its landing (the protected-path guard, a conflict: the owner's review)
  if (state.reason == 'proposal' && !parent_state?.standing_land) return 'main'
  if (state.reason == 'blocked' && state.final) return 'main'
  return 'delegated'
}

// a task row's decorations over its linked html: the marker linked to its worktree's review
// FIRST (design 2.4: the link reads the row's start, `#todo [word]`, so nothing may precede it),
// then a named item's label (_row_label) as a tag mark, the form the row's tag pass gives every
// tag (the render's mark wiring keeps its title and tap cue and lets clicks bubble to the row), then a child's ↳ prefix (the vault's
// project design 2.7); presentation only
function _decorate_row(html, text, state, anchor_builder, parent, label = null) {
  const marker = state?.worktree ? _marker_of(text) : null
  if (marker) {
    const anchor = anchor_builder?.(state.worktree, marker.word, `${state.worktree} · its changes against main in VS Code`)
    if (anchor) html = _link_marker(html, marker, anchor)
  }
  if (label) html = `<mark>${_.escape(label)}</mark> ${html}`
  return parent ? '↳ ' + html : html
}

// the label a row shows FIRST when its item is NAMED (the app's name: the unique label when the
// item has one, else the id reference): the row's click targets a named item by its label (since
// 2026-09-26), under which the app lists its children, and a suffix snippet (from the #todo tag
// on) never shows it. The label as the owner wrote it (`item.label` is the app's case-preserving
// text; a label is the text's first VISIBLE tag, so nothing hidden is shown); null for an unnamed
// item (its label shared, or none) or when the row already starts with the label as a whole tag
// (a prefix snippet that begins where the text does, or the label #todo itself)
function _row_label(item, shown) {
  const label = item.label
  if (!label || item.name != label) return null // unnamed: the name is the id reference
  const head = shown.substring(0, label.length)
  const rest = shown.substring(label.length)
  if (head.toLowerCase() == label.toLowerCase() && /^(?:$|[#\s<>&?!,.;:"'`(){}\[\]])/.test(rest)) return null
  return label
}

// a row's tooltip: the snippet in its lines, each by the row's own rule of what is visible
// (_visible). A line that the rule leaves empty goes (it held only hidden parts), blank lines
// go at the two ends, and the ellipsis stands only where the truncation left out something
// visible (`head`, `tail`: what it left out, see _extract_todo_snippet)
function _row_title(snippet, { head = '', tail = '' }) {
  // a text's lines by that rule: those that show something, and those that were blank already
  const lines = text => text.split('\n').flatMap(line => (_visible(line).trim() || !line.trim() ? [_visible(line)] : []))
  const shows = text => lines(text).some(line => line.trim())
  const kept = lines(snippet.slice(head ? 2 : 0, tail ? -2 : undefined)) // without the truncation's own marks
  while (kept.length && !kept[0].trim()) kept.shift()
  while (kept.length && !kept[kept.length - 1].trim()) kept.pop()
  return (shows(head) ? '… ' : '') + kept.join('\n') + (shows(tail) ? ' …' : '')
}

// the parent project's snippet for a child's tooltip (the item resolved silently), or its id
function _parent_of(id) {
  const parent = _item(id, { silent: true })
  const snippet = parent ? _extract_todo_snippet(parent) : null
  return snippet ? snippet.replace(/\s+/g, ' ').trim() : id
}

// a coarse age as of now (`<1m`, `5m`, `2h`, `3d`, `1y`, `3y9d`), or `?` without a projection
function _age(updated, now) {
  if (!updated) return '?'
  const s = Math.max(0, Math.floor((now - updated) / 1000))
  if (s < 60) return '<1m'
  if (s < 3600) return Math.floor(s / 60) + 'm'
  if (s < 86400) return Math.floor(s / 3600) + 'h'
  const d = Math.floor(s / 86400)
  if (d < 365) return d + 'd'
  const y = Math.floor(d / 365), r = d % 365
  return r ? `${y}y${r}d` : `${y}y`
}

// coarse time left until a snooze ends, rounded up to days (`<1m`, `1m`..`60m`, `2h`..`24h`,
// `2d`..`364d`, `1y`, `3y9d`..), `<1m` once passed, `SNOOZE_SOMEDAY_GLYPH` for the no-date
// sentinel, or '' without a snooze time
function _snooze_left(until, now) {
  if (!(typeof until == 'number' && Number.isFinite(until) && until > 0)) return ''
  if (_is_someday(until)) return SNOOZE_SOMEDAY_GLYPH
  const ms = until - now
  if (ms < 60_000) return '<1m'
  if (ms <= 3_600_000) return Math.ceil(ms / 60_000) + 'm'
  if (ms <= 86_400_000) return Math.ceil(ms / 3_600_000) + 'h'
  const d = Math.ceil(ms / 86_400_000)
  if (d < 365) return d + 'd'
  const y = Math.floor(d / 365), r = d % 365
  return r ? `${y}y${r}d` : `${y}y`
}

// time-left text (with repeat count from the 2nd snooze on), end-time tooltip, and accessible
// label (for the someday glyph alone) for a snoozed todo, shared by the snoozed list's row mark
// and the targeted item's upper-right status line; null when not snoozed
function _snooze_mark(store, now = Date.now()) {
  const until = store?.snoozed
  const left = _snooze_left(until, now)
  if (!left) return null
  const someday = _is_someday(until)
  const at = someday ? 'someday' : new Date(until).toLocaleString()
  const count = _snooze_count(store)
  const first = store?.snooze_first
  const text = count >= 2 ? `${left} ×${count}` : left
  const title =
    count >= 2
      ? `${at}\nsnoozed ${count} times` +
        (typeof first == 'number' && Number.isFinite(first) && first > 0 ? ` since ${new Date(first).toLocaleString()}` : '')
      : at
  const label = someday ? (count >= 2 ? `${at}, snoozed ${count} times` : at) : null
  return label ? { text, title, label } : { text, title }
}

// mask inert-region placeholders, inline code spans, markdown/wiki/bare/html links, and tags on
// a single line with equal-length sentinels so match indices stay aligned with the original line
function _mask_line(line, mask_tags = true, bare_url_re = /(^|[\s(])([a-z][-a-z0-9+.]*:\/\/[^\s)"]+)/gi, anchor_re = /<a\b[^>]*>.*?<\/a>/gi) {
  const mask = s => '\x01'.repeat(s.length)
  line = line.replace(/⟦[^⟧]*⟧/g, mask)
  if (line.includes('`')) {
    let out = ''
    for (let i = 0; i < line.length; ) {
      if (line[i] != '`') { out += line[i++]; continue }
      let n = 0
      while (line[i + n] == '`') n++
      let close = -1
      for (let j = i + n; j < line.length; ) {
        if (line[j] != '`') { j++; continue }
        let m = 0
        while (line[j + m] == '`') m++
        if (m == n) { close = j; break }
        j += m
      }
      if (close >= 0) { out += '\x01'.repeat(close + n - i); i = close + n }
      else { out += line.slice(i, i + n); i += n }
    }
    line = out
  }
  line = line
    .replace(/\[(?:\\.|[^\[\]\\]|\[(?:\\.|[^\[\]\\])*\])*\]\((?:\\.|[^()\\]|\([^()]*\))*\)/g, mask)
    .replace(/!?\[\[[^\]\r\n]+\]\]/g, mask)
    .replace(bare_url_re, (_, pre, body) => pre + mask(body))
    .replace(anchor_re, mask)
  if (!mask_tags) return line
  return line.replace(/(^|[\s(])(#[^#\s<>&?!,.;:"'`(){}\[\]]+)/g, (_, pre, body) => pre + mask(body))
}

// convert unsigned decimal digits (at most two fractional digits) to safe integer hundredths and
// 2-dp text; `value * 100` stays safe so integer products (`stake * chance` or `ask * 100`) stay exact
function _parse_hundredths(whole, frac) {
  const value = Number((whole ?? '0') + (frac ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(value) || !Number.isSafeInteger(value * 100)) return null
  return { value, text: `${Math.floor(value / 100)}.${String(value % 100).padStart(2, '0')}` }
}

// parse a todo's point score from its first line alone (first valid token there): optional sign,
// number, and lowercase unit `p` standing as its own token (`3p`, `+3p`, `-2p`, `0.5p`, `.5p`,
// `0p`), ignoring tokens inside inline code, links (markdown, wiki, urls, html anchors), tags,
// words, or later lines. Cannot share a runtime definition with logger.js (an optional separate
// item whose parse_numbers accepts names, comparisons, spaces before units, extra units, and
// aggregation); number+unit token form mirrors logger.js lines 130-136 (highlight rule) and
// 548-565 (parse_numbers), restricted to lowercase unit `p` alone. Returns `{ value, text, start,
// end }` where `text` is formatted purely from the parsed number (`+3`, `-2`, `0`), never a slice
// of `text`, and `start`/`end` locate the token on line 1 for row-display removal, or null when
// no valid token stands on line 1.
function _parse_score(text) {
  if (typeof text != 'string' || !text) return null
  const nl = text.search(/[\r\n\u2028\u2029]/)
  let line = nl < 0 ? text : text.slice(0, nl)
  if (!/\dp/.test(line)) return null
  line = _mask_line(line)
  const match = /(?:^|([\s;]))(([+-]?(?:\d+(?:\.\d+)?|\.\d+))p)(?=[\s,;:]|\.(?=[\s]|$)|$)/.exec(line)
  if (!match) return null
  const raw = Number(match[3])
  if (!Number.isFinite(raw)) return null
  const value = raw === 0 ? 0 : raw
  const start = match.index + (match[1] ? match[1].length : 0)
  const end = start + match[2].length
  return { value, text: value > 0 ? '+' + value : String(value), start, end }
}

// parse a line-1 trailing `#decision` tag (case-insensitive, after other content, as the last
// token or immediately before a final parsed score) and an optional immediately preceding
// whitespace-delimited `(stake:<num>)` or `(stake:<num>,odds:<pct>%)` group (lowercase keys,
// unsigned finite decimal with at most two fractional digits, whole percent 0-100, safe scaled
// hundredths * 100 ceiling 900719925474.09 keeping `value * (odds ?? 100)` exact, no internal
// spaces, no duplicate/conflicting group, outside masked code/links/tags/inert/comments; quotes
// are conservative — no prose quote parser, directly quoted groups rejected and earlier unmasked
// standalone `(stake:...)`/`(odds:...)` treated as duplicates, use inline code for examples);
// returns `{ start, end, stake }` on `raw` where `stake` is `{ value, text, odds, start, end }`
// (hundredths integer, 2-dp text, integer percent 0-100 or `null`) or `null`, or `null` when
// line 1 is not a decision
function _parse_decision(item, raw, score = null) {
  if (!item?.tags_visible?.includes('#decision') || typeof raw != 'string' || !raw) return null
  const nl = raw.search(/[\r\n\u2028\u2029]/)
  const line = nl < 0 ? raw : raw.slice(0, nl)
  if (/^[ \t]*>|^ *```|^    +[^-*+ ]/.test(line)) return null
  let end = line.replace(/\s+$/, '').length
  if (score && score.end === end && score.start > 0 && /\s/.test(line[score.start - 1])) {
    end = line.slice(0, score.start).replace(/\s+$/, '').length
  }
  const m = /^([\s\S]*\S)\s+(#decision)$/i.exec(line.slice(0, end))
  if (!m) return null
  const html_re = /<!--.*?-->|<script\b[^>]*>.*?<\/script>|<style\b[^>]*>.*?<\/style>/gi
  const strip_html = s => s.replace(html_re, '')
  const clean = strip_html(m[1])
  if (/<!--|<script\b|<style\b/i.test(clean) || !/\S/.test(clean)) return null
  const dec = { start: end - m[2].length, end, stake: null }
  if (!m[1].includes('(stake:')) return dec
  const masked = _mask_line(m[1].replace(html_re, s => '\x01'.repeat(s.length)))
  const sm = /^([\s\S]*\S)\s+(\(stake:(?:(\d+)(?:\.(\d{1,2}))?|\.(\d{1,2}))(?:,odds:(\d+)%)?\))$/.exec(masked)
  if (!sm) return dec
  if (!/\S/.test(strip_html(m[1].slice(0, sm[1].length)))) return dec
  if (/(?:^|\s)\(\s*(?:stake|odds)\s*:/i.test(sm[1])) return dec
  const parsed = _parse_hundredths(sm[3], sm[4] ?? sm[5])
  if (!parsed) return dec
  let odds = null
  if (sm[6] !== undefined) {
    const pct = Number(sm[6])
    if (!Number.isSafeInteger(pct) || pct < 0 || pct > 100) return dec
    odds = pct
  }
  dec.stake = { value: parsed.value, text: parsed.text, odds, start: masked.length - sm[2].length, end: masked.length }
  return dec
}

// true when a trimmed single line holds an actual unmasked `#decision` tag (outside inert
// placeholders, inline code, links, HTML comments/scripts/styles/tags, and macros); checks
// delimiters on the original line and survival at the same offset in the masked line
function _has_line_decision(trimmed, html_re, bare_url_re = undefined, tag_re = undefined, anchor_re = undefined) {
  if (!/#decision/i.test(trimmed)) return false
  const keep_ends = s => s[0] + '\x01'.repeat(s.length - 2) + s[s.length - 1]
  const re = tag_re ?? /<\/?[A-Za-z](?:"[^"]*"|[^>"])*?>|\<<[^\n]*?>>|@\{[^\n]*?\}@/g
  const dec_line = _mask_line(trimmed.replace(html_re, keep_ends), false, bare_url_re, anchor_re).replace(re, keep_ends)
  for (const m of trimmed.matchAll(/(?:^|[\s(])#decision(?=[#\s<>&?!,.;:"'`(){}\[\]]|$)/gi)) {
    if (dec_line.startsWith(m[0], m.index)) return true
  }
  return false
}

// parse a line-1 trailing `(ask:V,swing:S)` pair on a todo that holds neither a point score nor a
// decision (and no actual line-1 `#decision` tag): lowercase keys, fixed order, unsigned decimals
// with at most two fractional digits, ceiling 900719925474.09 on each field, no internal spaces,
// no earlier conflicting `(ask|swing|stake|odds):` opener on the masked prefix, same line
// boundaries, blocked lines, HTML exclusions, and length-preserving masking as the stake reader;
// returns `{ value, text, swing, swing_text, start, end }` on `raw` or `null`
function _parse_ask(item, raw, score = null, decision = null) {
  if (score || decision || typeof raw != 'string' || !raw) return null
  const nl = raw.search(/[\r\n\u2028\u2029]/)
  const line = nl < 0 ? raw : raw.slice(0, nl)
  if (!line.includes('(ask:')) return null
  if (/^[ \t]*>|^ *```|^    +[^-*+ ]/.test(line)) return null
  const trimmed = line.replace(/\s+$/, '')
  const html_re = /<!--.*?-->|<script\b[^>]*>.*?<\/script>|<style\b[^>]*>.*?<\/style>/gi
  const strip_html = s => s.replace(html_re, '')
  const clean = strip_html(trimmed)
  if (/<!--|<script\b|<style\b/i.test(clean) || !/\S/.test(clean)) return null
  if (_has_line_decision(trimmed, html_re)) return null
  const masked = _mask_line(trimmed.replace(html_re, s => '\x01'.repeat(s.length)))
  const am =
    /^([\s\S]*\S)\s+(\(ask:(?:(\d+)(?:\.(\d{1,2}))?|\.(\d{1,2})),swing:(?:(\d+)(?:\.(\d{1,2}))?|\.(\d{1,2}))\))$/.exec(
      masked
    )
  if (!am) return null
  if (!/\S/.test(strip_html(trimmed.slice(0, am[1].length)))) return null
  if (/(?:^|\s)\(\s*(?:ask|swing|stake|odds)\s*:/i.test(am[1])) return null
  const val = _parse_hundredths(am[3], am[4] ?? am[5])
  const sw = _parse_hundredths(am[6], am[7] ?? am[8])
  if (!val || !sw) return null
  return {
    value: val.value,
    text: val.text,
    swing: sw.value,
    swing_text: sw.text,
    start: masked.length - am[2].length,
    end: masked.length,
  }
}

// parse a line-1 trailing `(pull:N,for:NAME)` group on a scored outcome (including `0p`, single
// unmasked point token matching `score`, no decision or actual line-1 `#decision` tag): lowercase
// keys in order, no internal spaces, optional ASCII sign and unsigned decimal with at most two
// fractional digits up to ceiling 900719925474.09, rounding-aware bound `|score| >= (c - 0.5) / 100`,
// `for:` name of lowercase ASCII words separated by single hyphens (<= 40 chars, whole word `vs`
// reserved), no earlier conflicting `(pull|for|ask|swing|stake|odds):` opener on the masked prefix,
// same blocked lines, HTML exclusions, and length-preserving masking (plus HTML tags and macros) as
// the ask and decision readers; returns `{ value, text, for_name, start, end }` on `raw` or `null`
function _parse_pull(raw, score = null, decision = null) {
  if (!score || decision || typeof raw != 'string' || !raw) return null
  const nl = raw.search(/[\r\n\u2028\u2029]/)
  const line = nl < 0 ? raw : raw.slice(0, nl)
  if (!line.includes('(pull:')) return null
  if (/^[ \t]*>|^ *```|^    +[^-*+ ]/.test(line)) return null
  const trimmed = line.trimEnd()
  const html_re = /<!--.*?-->|<script\b[^>]*>.*?<\/script>|<style\b[^>]*>.*?<\/style>/gi
  const strip_html = s => s.replace(html_re, '')
  const clean = strip_html(trimmed)
  if (/<!--|<script\b|<style\b/i.test(clean) || !/\S/.test(clean)) return null
  const pull_url_re = /(^|[\s(])([a-z][-a-z0-9+.]*:\/\/[^\s)"'<>}]+)/gi
  const pull_tag_re = /<[A-Za-z][^\s<>]*>|<\/?[A-Za-z](?:"[^"]*"|'[^']*'|[^>"'])*?>|\<<[^\n]*?>>|@\{[^\n]*?\}@/g
  if (_has_line_decision(trimmed, html_re, pull_url_re, pull_tag_re)) return null
  const mask = s => '\x01'.repeat(s.length)
  const masked = _mask_line(trimmed.replace(html_re, mask), true, pull_url_re).replace(pull_tag_re, mask)
  const pm =
    /^([\s\S]*\S)\s+(\(pull:([+-]?)(?:(\d+)(?:\.(\d{1,2}))?|\.(\d{1,2})),for:([a-z0-9]+(?:-[a-z0-9]+)*)\))$/.exec(
      masked
    )
  if (!pm) return null
  const name = pm[7]
  if (name.length > 40 || name.split('-').includes('vs')) return null
  if (!/\S/.test(strip_html(trimmed.slice(0, pm[1].length)))) return null
  if (/(?:^|\s)\(\s*(?:pull|for|ask|swing|stake|odds)\s*:/i.test(pm[1])) return null
  let matched = false
  for (const m of masked.matchAll(/(?:^|([\s;]))(([+-]?(?:\d+(?:\.\d+)?|\.\d+))p)(?=[\s,;:]|\.(?=[\s]|$)|$)/g)) {
    const s = m.index + (m[1] ? m[1].length : 0)
    if (matched || s !== score.start || s + m[2].length !== score.end) return null
    matched = true
  }
  if (!matched) return null
  const parsed = _parse_hundredths(pm[4], pm[5] ?? pm[6])
  if (!parsed) return null
  if (Math.abs(score.value) < (parsed.value - 0.5) / 100) return null
  const value = parsed.value === 0 ? 0 : pm[3] === '-' ? -parsed.value : parsed.value
  return {
    value,
    text: parsed.text,
    for_name: name,
    start: masked.length - pm[2].length,
    end: masked.length,
  }
}

// parse a line-1 trailing `(hinge:N)` group on an answered question (no point score including `0p`,
// no decision or actual line-1 `#decision` tag, no ask pair): lowercase key, unsigned finite
// decimal with at most two fractional digits up to ceiling 900719925474.09 via `_parse_hundredths`,
// no internal spaces, preceding content and whitespace, trimmed end, no earlier conflicting
// `(hinge|ask|swing|stake|odds|pull|for):` opener on the masked prefix, same blocked lines, HTML
// exclusions, and pull's URL/tag masking for both prefix and `_has_line_decision`; returns
// `{ value, text, start, end }` on `raw` or `null`
function _parse_hinge(raw, score = null, decision = null, ask = null) {
  if (score || decision || ask || typeof raw != 'string' || !raw) return null
  const nl = raw.search(/[\r\n\u2028\u2029]/)
  const line = nl < 0 ? raw : raw.slice(0, nl)
  if (!line.includes('(hinge:')) return null
  if (/^[ \t]*>|^ *```|^    +[^-*+ ]/.test(line)) return null
  const trimmed = line.trimEnd()
  const html_re = /<!--.*?-->|<script\b[^>]*>.*?<\/script>|<style\b[^>]*>.*?<\/style>/gi
  const strip_html = s => s.replace(html_re, '')
  const clean = strip_html(trimmed)
  if (/<!--|<script\b|<style\b/i.test(clean) || !/\S/.test(clean)) return null
  const url_re = /(^|[\s(])([a-z][-a-z0-9+.]*:\/\/[^\s)"'<>}]+)/gi
  const tag_re = /<[A-Za-z][^\s<>]*>|<\/?[A-Za-z](?:"[^"]*"|'[^']*'|[^>"'])*?>|\<<[^\n]*?>>|@\{[^\n]*?\}@/g
  const anchor_re = /<a(?=[\s>])[^>]*>.*?<\/a>/gi
  if (_has_line_decision(trimmed, html_re, url_re, tag_re, anchor_re)) return null
  const mask = s => '\x01'.repeat(s.length)
  const masked = _mask_line(trimmed.replace(html_re, mask), true, url_re, anchor_re).replace(tag_re, mask)
  const hm = /^([\s\S]*\S)\s+(\(hinge:(?:(\d+)(?:\.(\d{1,2}))?|\.(\d{1,2}))\))$/.exec(masked)
  if (!hm) return null
  if (/(?:^|([\s;]))(([+-]?(?:\d+(?:\.\d+)?|\.\d+))p)(?=[\s,;:]|\.(?=[\s]|$)|$)/.test(masked)) return null
  if (!/\S/.test(strip_html(trimmed.slice(0, hm[1].length)))) return null
  if (/(?:^|\s)\(\s*(?:hinge|ask|swing|stake|odds|pull|for)\s*:/i.test(hm[1])) return null
  const parsed = _parse_hundredths(hm[3], hm[4] ?? hm[5])
  if (!parsed) return null
  return {
    value: parsed.value,
    text: parsed.text,
    start: masked.length - hm[2].length,
    end: masked.length,
  }
}

// strip the parsed score span `[start, end)` from a display snippet while preserving a separating
// space so tag boundaries (todo and hidden tags) and adjacent tokens are never merged
function _strip_score_span(text, start, end) {
  const head = text.slice(0, start)
  let tail = text.slice(end)
  if (/^[ \t]*[,;:]/.test(tail)) {
    const m = tail.match(/^[ \t]*[,;:]([ \t]*)/)
    if (m) {
      const after_sep = tail.slice(m[0].length)
      const had_ws = /[ \t]/.test(m[1])
      if (head.endsWith(';') && tail.trimStart()[0] == ';') {
        tail = (had_ws ? ' ' : '') + after_sep
      } else if (/[ \t]$/.test(head) || /^[ \t]*$/.test(head)) {
        tail = after_sep
      }
    }
  }
  if (/^[ \t]*$/.test(head)) return tail.replace(/^[ \t]+/, '')
  if (!tail || /^[\r\n\u2028\u2029]/.test(tail)) return head.replace(/[ \t]+$/, '') + tail
  const lead_ws = /[ \t]+$/.test(head)
  const trail_ws = /^[ \t]+/.test(tail)
  if (lead_ws && trail_ws) return head.replace(/[ \t]+$/, ' ') + tail.replace(/^[ \t]+/, '')
  if (lead_ws && /^[.,;:!?]/.test(tail)) return head.replace(/[ \t]+$/, '') + tail
  return head + tail
}

// build a row's display snippet from the already-extracted original snippet (`orig_text`, `pos`),
// omitting the parsed line-1 score span for display only with zero extra tag scans. Preserves the
// original side unless a bare tag alone precedes the todo tag with the score right after the todo
// tag followed by title text (repairing bare-name `-2p forecast` rows without altering markers or logs)
function _display_snippet(raw, score, orig_text, orig_cut, pos, disp_cut, decision = null, ask = null, pull = null, hinge = null) {
  const spans = [score, decision, decision?.stake, ask, pull, hinge].filter(Boolean).sort((a, b) => b.start - a.start)
  if (!spans.length || !pos || typeof raw != 'string') {
    Object.assign(disp_cut, orig_cut)
    return orig_text
  }
  const strip = (text, shift, min, max, cap = Infinity) => {
    for (const sp of spans) {
      if (sp.end > cap) continue
      const s = sp.start + shift
      const e = sp.end + shift
      if (s >= min && e <= Math.min(max, text.length) && text.slice(s, e) === raw.slice(sp.start, sp.end)) {
        text = _strip_score_span(text, s, e)
      }
    }
    return text
  }
  const off = pos.todo_offset
  if (
    score &&
    !pos.use_suffix &&
    score.start > off + 5 &&
    /^[ \t]+$/.test(raw.slice(off + 5, score.start)) &&
    /^[ \t]*#[^#\s<>&?!,.;:"'`(){}\[\]]+[ \t]+$/.test(raw.slice(0, off)) &&
    /\S/.test(raw.slice(score.end))
  ) {
    let text = _without_log(raw.substring(off)).split(CHAT_DELIMITER, 1)[0].trimEnd()
    text = strip(text, -off, 0, text.length)
    if (_visible(text).replace(/\s+/g, ' ').trim() != '#todo') {
      if (text.length > 200) {
        const cutoff = text.substr(200).search(/\s/)
        if (cutoff >= 0) {
          disp_cut.tail = text.substr(200 + cutoff)
          text = text.substr(0, 200 + cutoff) + ' …'
        }
      }
      return text
    }
  }
  Object.assign(disp_cut, orig_cut)
  if (pos.use_suffix) return strip(orig_text, -off, 0, orig_cut.tail ? orig_text.length - 2 : orig_text.length)
  return strip(orig_text, orig_cut.head ? 2 - orig_cut.head.length : 0, orig_cut.head ? 2 : 0, orig_text.length, off)
}

// the rendered cost (the twin of the vault's format_money, design 9.6): the known sum, `+?`
// when some paid work's cost is unknown, `$?` when only unknown costs exist; then the
// subscription runtime's share as the chat footer's qualifier (` (sub)` when every known
// dollar is the runtime's, ` (sub $2.00)` for a part, nothing when none is); '' when all are zero
function _cost_text(cost, sub, unknown) {
  const known = typeof cost == 'number' && Number.isFinite(cost) && cost > 0
  const has_unknown = typeof unknown == 'number' && Number.isFinite(unknown) && unknown > 0
  // the cents rule of the vault's format_cost (the scaled float, rounded half-up): a bare
  // toFixed(2) rounds the exact binary value, so 1.115 would give $1.11 here and $1.12 there,
  // and the all/part decision below would flip with it
  const cents = x => (Math.floor(x * 100 + 0.5) / 100).toFixed(2)
  if (known) {
    const total = cents(cost)
    let text = '$' + total + (has_unknown ? '+?' : '')
    const sub_val = typeof sub == 'number' && Number.isFinite(sub) && sub > 0 ? sub : 0
    const sub_text = sub_val > 0 ? cents(sub_val) : '0.00'
    const all = sub_val >= cost || sub_text == total
    if (sub_text != '0.00') text += all ? ' (sub)' : ' (sub $' + sub_text + ')'
    return text
  }
  return has_unknown ? '$?' : ''
}

// the row's stats suffix (design 9.6): ` · 2w · $14.50` from the projection's stats (workers
// started, the summed nominal cost; a project's active children ahead, ` · 3c · 5w · $41.20`,
// the vault's project design 2.5), nothing for a projection without them
function _stats_suffix(stats) {
  if (!stats || typeof stats != 'object') return ''
  const parts = []
  // a project's active children first (the vault's project design 2.5), then the workers
  if (typeof stats.children == 'number' && stats.children > 0) parts.push(stats.children + 'c')
  if (typeof stats.workers == 'number' && stats.workers > 0) parts.push(stats.workers + 'w')
  const cost = _cost_text(stats.cost, stats.sub, stats.unknown)
  if (cost) parts.push(cost)
  return parts.length ? ' · ' + parts.join(' · ') : ''
}

// the age mark's tooltip: the absolute time of the last state change, the first delegation,
// the next wake (when armed), and who worked on the todo (design 9.6: stats.agents)
function _age_title(updated, stats, wake = undefined) {
  const lines = [updated ? new Date(updated).toLocaleString() : 'not acknowledged yet']
  if (stats && typeof stats == 'object' && typeof stats.since == 'number' && stats.since > 0)
    lines.push('delegated ' + new Date(stats.since).toLocaleString())
  if (typeof wake == 'number' && wake > 0) lines.push('next wake ' + new Date(wake).toLocaleString())
  if (stats && typeof stats == 'object' && Array.isArray(stats.agents)) {
    const nonneg = x => typeof x == 'number' && Number.isFinite(x) && x >= 0
    for (const entry of stats.agents) {
      if (!Array.isArray(entry) || (entry.length != 3 && entry.length != 6)) continue
      const [raw_name, raw_model, count] = entry
      if (typeof raw_name != 'string' || typeof raw_model != 'string') continue
      if (!Number.isInteger(count) || count <= 0) continue
      let cost_str = ''
      if (entry.length == 6) {
        const [, , , cost, sub, unknown] = entry
        if (!nonneg(cost) || !nonneg(sub) || !nonneg(unknown)) continue
        cost_str = _cost_text(cost, sub, unknown)
      }
      const name = raw_name.replace(/\s+/g, ' ').trim()
      const model = raw_model.replace(/\s+/g, ' ').trim()
      let line
      if (!name && !model) {
        line = 'and ' + count + (count == 1 ? ' other' : ' others')
      } else {
        const label = name && model ? name + ' · ' + model : name || model
        line = count > 1 ? label + ' ×' + count : label
      }
      lines.push(cost_str ? line + ' · ' + cost_str : line)
    }
  }
  return lines.join('\n')
}

// a delegated todo's next wake as a suffix (the projection's `wake`, the vault's project design
// 2.10): ` · wake in <left>` in the list's one-unit future format via `_snooze_left(wake, now)`
// (`<1m`, `5m`, `2h`, `3d`; rounded up), ` · wake due` at or after its deadline (the suffix
// describes the clock at render time; the bridge's tick clears the wake as it claims the turn),
// and nothing without a finite positive wake or for snooze's `SNOOZE_SOMEDAY` sentinel. Without it
// a project between turns looked like one mid-turn: `[working]` with no run in `#vault` (the owner,
// 2026-09-30)
// time left until an armed wake (`<1m`, `5m`, `2h`, `3d`), `due` at or past zero, or '' without a valid wake
function _wake_left(wake, now) {
  if (!(typeof wake == 'number' && Number.isFinite(wake) && wake > 0) || _is_someday(wake)) return ''
  return wake <= now ? 'due' : _snooze_left(wake, now)
}

function _wake_suffix(wake, now) {
  if (!(typeof wake == 'number' && Number.isFinite(wake) && wake > 0) || _is_someday(wake)) return ''
  if (wake <= now) return ' · wake due'
  return ' · wake in ' + _snooze_left(wake, now)
}

// fresh reported-work expiry on a delegated agent-held task (`now < work_until <= wake`, never someday), or 0
function _work_until(item, now = Date.now(), state = item ? _task_state(item) : null) {
  if (!state || state.held != 'agent' || (state.project && ['question', 'blocked', 'budget'].includes(state.reason))) return 0
  if (_is_someday(item?._global_store?._todoer?.snoozed)) return 0
  const { wake, work_until: until } = state
  return typeof wake == 'number' && Number.isFinite(wake) && wake > 0 && !_is_someday(wake) &&
    typeof until == 'number' && Number.isFinite(until) && !_is_someday(until) && until > now && until <= wake ? until : 0
}

// whether an agent is at work on the item now: it runs or carries an agent's mark, which is what
// the #vault item's sparkle lists (vault_status_rows). An armed wake can stand beside that (a todo
// delegated again before its clock), and the waiting tint then gives way to the blue
function _busy(item, now = Date.now(), state = undefined, until = undefined) {
  return !!item && (!!item.running || !!item.acting || !!(until ?? _work_until(item, now, state)))
}

function _sync_busy_mark(mark, now, widget = mark.closest?.('.todoer-widget') ?? null, redraws = null, pressing = false) {
  const id = mark.closest('.list-item-container')?.getAttribute('data-id')
  const item = id ? _item(id, { silent: true }) : null
  const state = item ? _task_state(item) : null
  const until = _work_until(item, now, state)
  const busy = _busy(item, now, state, until)
  const prev = typeof mark._busy == 'boolean' ? mark._busy : !!mark.classList.contains?.('busy')
  const wake = !!mark.classList.contains?.('wake')
  const locked = pressing || !!widget?.classList?.contains?.('dragging')
  if (busy !== prev && widget?._rerender && (!mark._rings || (locked && wake))) {
    if (redraws) redraws.add(widget)
    else widget._rerender()
    return true
  }
  if (until) mark._work_until = until
  else delete mark._work_until
  mark._busy = busy
  if (wake && busy !== prev) {
    mark.classList.toggle('busy', busy)
    if (mark._wake_left_el) mark._wake_left_el.textContent = busy ? '' : ' ' + _wake_left(mark._wake_at, now)
  }
  return false
}

// scans all delegated age marks (including clockless and retained folded rows), redrawing each
// affected widget once on a group change (deferring while pressed) or retinting ringing rows in place
function _busy_marks() {
  const now = Date.now()
  const redraws = new Set()
  const pressing = !!(document.querySelector?.('.todoer-widget.dragging') || (typeof Sortable != 'undefined' && Sortable.dragged?.closest?.('.todoer-widget')))
  for (const widget of document.querySelectorAll('.todoer-widget')) {
    if (!widget._delegated) continue
    for (const mark of widget.querySelectorAll('.list-item-container[data-id] mark.age')) {
      if (_sync_busy_mark(mark, now, widget, redraws, pressing)) break
    }
  }
  for (const widget of redraws) widget._rerender()
  if (typeof _sync_item_meta == 'function') _sync_item_meta()
}

// a fresh command id (the wrapper name suffix; the bridge disposes of every id it observes once)
const _command_id = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('')

// the marker token adjacent to the #todo tag on its snippet side (design 2.4): written (or
// replaced, or removed with word=null) on the todo line only, over the widget's own grammar
// view of the tag; every other byte of the text is preserved
function _set_marker(text, word) {
  const todo_offset = _todo_offset(text)
  if (todo_offset < 0) return text
  const tag_end = todo_offset + 5
  const line_start = text.lastIndexOf('\n', todo_offset) + 1
  let line_end = text.indexOf('\n', todo_offset)
  if (line_end < 0) line_end = text.length
  const after = text.substring(tag_end, line_end) // the todo line's own suffix (the edit site)
  const before = text.substring(line_start, todo_offset) // the todo line's own prefix
  const use_suffix = _snippet_uses_suffix(text, todo_offset) // the snippet's own decision
  const marker = word ? `[${word}]` : ''
  if (use_suffix) {
    const m = after.match(/^ \[[a-z]+\]/)
    const rest = m ? after.substring(m[0].length) : after
    return text.substring(0, tag_end) + (marker ? ' ' + marker : '') + rest + text.substring(line_end)
  }
  const m = before.match(/\[[a-z]+\] $/)
  const head = m ? before.substring(0, before.length - m[0].length) : before
  return text.substring(0, line_start) + head + (marker ? marker + ' ' : '') + text.substring(todo_offset)
}

// the marker a snippet carries where the writer places it (design 2.4): `#todo [word]` at the
// start of a suffix snippet, `[word] #todo` at the end of a prefix one; {word, suffix}, or null
// when the todo line carries none (the owner removed it; a bracketed word elsewhere is theirs)
function _marker_of(snippet) {
  const suffix = snippet.match(/^#todo \[([a-z]+)\]/)
  if (suffix) return { word: suffix[1], suffix: true }
  const prefix = snippet.match(/\[([a-z]+)\] #todo$/)
  return prefix ? { word: prefix[1], suffix: false } : null
}

// the marker word linked over the row's html (escaped, its passes applied) by `anchor_html` —
// #vault's own review anchor for the worktree, built around the marker word: the anchor wraps
// the word, the brackets stay text, and the slot is found on the tag's own <mark>#todo</mark>
// (the writer's position: a bracketed word elsewhere is never linked, and owner text cannot
// spoof the mark). The anchor carries its own click stop, which is also what keeps the row's
// anchor pass off it (no target, so the vscode: url opens in place, as #vault's link does).
// The html comes back unchanged when the slot is not there (the markdown pass consumed it)
function _link_marker(html, marker, anchor_html) {
  const tag = '<mark>#todo</mark>'
  const anchor = `[${anchor_html}]`
  if (marker.suffix) {
    const head = `${tag} [${marker.word}]`
    return html.startsWith(head) ? `${tag} ${anchor}${html.substring(head.length)}` : html
  }
  const tail = `[${marker.word}] ${tag}`
  return html.endsWith(tail) ? html.substring(0, html.length - tail.length) + `${anchor} ${tag}` : html
}

// the review-anchor builder for a task's worktree ((name, text, title) => anchor html, or
// null), from the #vault item (design mind_vault_item 10): its `vault_review_anchor` — the ONE
// anchor form of the review url, so a marker click takes the same path as a click on the
// #vault row's link — reached through the app's eval in that item's own scope (an item's
// functions are in scope for its dependents only, and #vault is nobody's dependency), over the
// vault root its listing carries (`_bridge.root`), for the worktrees the listing names (the
// undecided ones that exist: the projection keeps a retired worktree's name, so the listing
// decides, as it does for #vault's own links; by the listing's OWN keys, since a worktree can
// be named as an inherited property is, `constructor`). Null without the item, its builder, or
// a root: the marker stays plain text
function _review_anchor_builder() {
  try {
    const vault = _item('#vault', { silent: true })
    const bridge = vault?._global_store?._bridge
    if (!bridge?.root) return null
    const build = vault.eval("typeof vault_review_anchor == 'function' ? vault_review_anchor : null")
    if (typeof build != 'function') return null
    return (name, text, title) =>
      Object.hasOwn(bridge.worktrees ?? {}, name) ? build(name, bridge.root, 'review', text, title) || null : null
  } catch (e) {
    return null // a #vault that cannot evaluate (a missing dependency): no link
  }
}

// re-render every todoer widget (the overlay changed)
function _rerender_todoer_widgets(only = null) {
  let first_error = null
  let threw = false
  each(_todoer.dependents, dep => {
    const item = _item(dep)
    item.elem?.querySelectorAll('.todoer-widget').forEach(widget => {
      if (only && widget !== only) return
      try {
        _render_todoer_widget(widget, item)
      } catch (e) {
        if (!threw) {
          threw = true
          first_error = e
        }
      }
    })
  })
  if (typeof _bin_buttons == 'function') _bin_buttons(_selected_item())
  if (typeof _sync_item_meta == 'function') _sync_item_meta()
  if (threw) throw first_error
}

// enqueue a command document through the app's narrow operation (design 2.2, 3.1): the overlay
// begins at the enqueue; a terminal create failure is retried ONCE with the same id, then
// reported and the overlay cleared
async function _enqueue_command(item, command, retry_id = null) {
  const arrival_retired = typeof _arrival_retire == 'function' && _arrival_retire(item?.id)
  let enqueued
  try {
    enqueued = await window._enqueue_hidden_document('task_command_' + command.id, command, retry_id)
  } catch (e) {
    _clear_pending(item, command.id) // a retry that could not be prepared: its overlay goes
    if (arrival_retired) {
      _badge_schedule()
      _rerender_todoer_widgets()
    }
    alert(`could not ${command.kind} ${item.name}: ${e?.message ?? e}`)
    return false
  }
  // the FIRST enqueue takes the overlay; a retry keeps whatever gesture is pending now (a
  // newer take-back must not be replaced by an older delegate's transport)
  if (!retry_id) {
    _pending_commands()[item.id] = command.kind == 'delegate' ? { id: command.id, kind: command.kind, at: command.at } : { id: command.id, kind: command.kind }
    _badge_schedule()
    _rerender_todoer_widgets()
  }
  enqueued.written.catch(e => {
    if (!retry_id) {
      console.warn(`retrying ${command.kind} ${command.id} of ${item.name} once: ${e?.message ?? e}`)
      return _enqueue_command(item, command, enqueued.id)
    }
    _clear_pending(item, command.id) // only this command's own overlay
    alert(`${command.kind} of ${item.name} was not saved: ${e?.message ?? e}`)
  })
  return true
}

// clear the item's pending overlay when it belongs to the given command (never a newer one)
function _clear_pending(item, command_id) {
  const pending = _pending_commands()
  if (pending[item.id]?.id != command_id) return
  delete pending[item.id]
  _badge_schedule()
  _rerender_todoer_widgets()
}

// why a gesture on `item` is refused out of hand, as the word that says so, or null: the checks
// every gesture shares
function _task_refusal(item, kind) {
  if (!item.tags.includes('#todo')) return `cannot ${kind} ${item.name}: not a #todo item`
  if (!item.saved_id) return `cannot ${kind} ${item.name}: item not saved yet`
  return null
}

// the checks every gesture shares; returns the target item or null (reported)
function _task_target(item, kind) {
  if (!item) return null
  const word = _task_refusal(item, kind)
  if (word) alert(word)
  return word ? null : item
}

// WHY A PRESS WOULD BE REFUSED before anything is asked of the bridge or written, as the word
// that says so, or null: one function for each press that has such refusals, read by the action
// itself (which says the word) and by what the shortcuts' menu lists (_row_can), so that the
// menu cannot offer a press that its action refuses. They read and change nothing.
// A delegation: no todo, not saved yet (a todo just made has a row before its first save), an
// unsaved edit in its open editor, a take-back that the bridge has not acknowledged yet (the
// todo stands in the main list by then, with the delegate button), an app without the grammar
function _delegate_refusal(item) {
  const word = _task_refusal(item, 'delegate') ?? _draft_word(item, _BIN_DRAFT.agent) // (the marker's write would replace what the editor holds)
  if (word) return word
  const pending = _pending_commands()[item.id]
  if (pending?.kind == 'takeback' && !_task_state(item)?.acked?.[pending.id]) return `take-back of ${item.name} pending; delegate again after it is acknowledged`
  return window._grammar?.version >= 2 ? null : 'please reload to delegate todos (app update required)'
}

// a take-back: no todo, not saved yet, an unsaved edit (the bridge's write of its marker follows)
function _takeback_refusal(item) {
  return _task_refusal(item, 'take back') ?? _draft_word(item, _BIN_DRAFT.owner)
}

// a completion: an app without the grammar, an unsaved edit (a whole-item write would replace
// what the editor holds)
function _complete_refusal(item) {
  return window._grammar?.version >= 2 ? _draft_word(item, _BIN_DRAFT.done) : 'please reload to complete todos (app update required)'
}

// a deletion: an unsaved edit
function _delete_refusal(item) {
  return _draft_word(item, _BIN_DRAFT.cancel)
}

const _BIN_REFUSAL = { agent: _delegate_refusal, done: _complete_refusal, cancel: _delete_refusal, owner: _takeback_refusal }

// the presentation write of a delegation, bound to the gesture that asks for it. It is the gesture's (a drop
// into the agent bin, a command): its intent is captured when this is called, at the gesture and BEFORE any
// wait (the created todo's save, the command's enqueue), and the write made through it afterwards is the
// user's (the app's window._carry_input: a write that re-orders the list is a history step only as the user's
// own; captured after a wait it came from no input). An app without the carry writes as before
function _carried_write() {
  const write = (item, text) => item.write(text, '', { skip_save: false }) // saved in an open editor too (it holds no draft: _delegate)
  return typeof window._carry_input == 'function' ? window._carry_input(write) : write
}

// delegate a todo (design 2.3): the body is captured BEFORE the presentation edits (the route
// tag and the [delegated] marker) so the instruction is exactly what the owner wrote; a refused
// enqueue (the size gate) reports and changes nothing; a pending take-back refuses the gesture
async function _delegate(item, write = _carried_write()) {
  if (!item) return false
  const refusal = _delegate_refusal(item)
  if (refusal) {
    alert(refusal)
    return false
  }
  const state = _task_state(item)
  const came_up = state?.surfaced // what the owner has seen of it at this gesture (its bell is cleared below); nothing where the bridge held none
  const prev_wake = item._global_store?._todoer?.wake
  const seen_wake = prev_wake && typeof prev_wake == 'object' ? { by: prev_wake.by, at: prev_wake.at } : null
  // the capture is the RAW text (item.text): item.read() is the grammar view, whose inert
  // regions (the agent's answers and plans) are tokens, never the bytes the bridge must see
  const grammar = window._grammar
  const command = {
    task: item.saved_id,
    id: _command_id(),
    kind: 'delegate',
    epoch: state?.epoch ?? 0,
    at: Date.now(),
    body: item.text,
  }
  if (!(await _enqueue_command(item, command))) return false
  // the owner has acted on what came up, whatever its bell showed: a take-back raises the count
  // without a bell (their own act), and the delegation that follows must not ring as a check-in
  const cur_wake = item._global_store?._todoer?.wake
  const same_wake =
    !!seen_wake &&
    !!cur_wake &&
    typeof cur_wake == 'object' &&
    cur_wake.by === seen_wake.by &&
    cur_wake.at === seen_wake.at
  if (same_wake) {
    const store = (item.global_store._todoer ??= {})
    if (came_up > 0 && !(store.bell >= came_up)) store.bell = came_up
    delete store.wake
  } else {
    _clear_bell(item, came_up)
  }
  // the presentation: the marker at every delegation and the route tag once, planned over the
  // grammar view of the CURRENT raw text (an edit made during the await is kept; the inert
  // regions survive the rewrite); a refused write is repaired by the bridge at the next state change
  // An edit TYPED into the item's open editor during the enqueue's wait is a draft by now, and
  // the write would put its text in the draft's place: the command is accepted, the delegation
  // stands, and the presentation is left to the bridge (the review, 2026-11-24)
  if (_draft(item)) console.warn(`delegate: ${item.name} holds an edit made since; the marker is left to the bridge`)
  else {
    const text = grammar.edit(item.text, view => _delegated_view(view))
    if (write(item, text) !== true) console.warn(`delegate: presentation write refused for ${item.name}`)
  }
  // a delegated item cannot be snoozed: delegating a snoozed one clears its snooze (design 2.3)
  if (item._global_store._todoer?.snoozed) item.global_store._todoer.snoozed = 0
  return true
}

// the grammar view of a delegated item: the [delegated] marker on the todo line and the route
// tag once (checked on the text: hidden tags are not in item.tags)
function _delegated_view(view) {
  view = _set_marker(view, 'delegated')
  if (!view.match(/(^|\s)#_agent\/vault(?=[\s<>&?!,.;:"'`(){}\[\]]|$)/)) view = view.replace(/\s*$/, '\n#_agent/vault\n')
  return view
}

// take a delegated todo back (design 2.3): the command alone; the bridge writes [taken]
async function _takeback(item) {
  if (!item) return false
  const refusal = _takeback_refusal(item)
  if (refusal) {
    alert(refusal)
    return false
  }
  const state = _task_state(item)
  const command = { task: item.saved_id, id: _command_id(), kind: 'takeback', epoch: state?.epoch ?? 0, at: Date.now() }
  if (!(await _enqueue_command(item, command))) return false
  const cur = _item(item.id, { silent: true })
  if (cur && _dnd_waited(cur._global_store?._todoer)) delete cur.global_store._todoer.wake
  return true
}

// the item a command names, else the targeted (selected) item; null when neither resolves
function _command_target(name, command) {
  const id = name || document.querySelector('.container.target')?.getAttribute('data-item-id')
  const item = id ? _item(id, { silent: true }) : null
  if (!item) alert(`${command}: ${name ? name + ' missing or ambiguous' : 'no target item'}`)
  return item
}

// => /delegate [item|text]
// delegate a todo to the vault agent: its task starts or resumes
// | `/delegate` | the targeted item
// | `/delegate item` | that item
// | `/delegate text` | a new todo with that text (a `#todo` first word is kept as written)
async function _on_command_delegate(args, name) {
  // a reference is an empty argument (the target), a `#name` or `id:` first word (the todoer's own
  // reference syntax) or a whole argument _item resolves (a bare id); any other text is a new todo,
  // the exact first word `#todo` (the tag itself, never a name) included: that text is created as written
  const tagged = name == '#todo'
  if (args && (tagged || (!name?.startsWith('#') && !name?.startsWith('id:') && !_exists(args)))) return _delegate_text(args, tagged)
  const item = _command_target(name, '/delegate')
  // a refused gesture (reported in a dialog) leaves the command in the box, as /edit does; a
  // handled one returns nothing, and the app then clears the box (a null return left the
  // command in it; the owner, 2026-11-16)
  if (!item || !(await _delegate(item))) return `/delegate ${args}`
}

// the plain-text form: the todo is created as /todo creates it (the app's {text} return, its
// init hook handing the created item over) and delegated once its save gives it the id the
// command names; a `tagged` text (its first word the tag) is created as written, never tagged
// twice; the grammar gate is checked BEFORE the creation (a refusal leaves the command in the
// box), and after it the command never comes back (a retry would create a second todo)
function _delegate_text(text, tagged = false) {
  if (!(window._grammar?.version >= 2)) {
    alert('please reload to delegate todos (app update required)')
    return `/delegate ${text}`
  }
  return { text: tagged ? text : '#todo ' + text, edit: false, init: item => _delegate_created(item) }
}

// delegate a todo created a moment ago, once saved (bounded): a save that does not come is
// reported (the gesture reports its own refusals) and the todo stays on the main list
async function _delegate_created(item, wait = SAVE_WAIT_MS) {
  if (!item) return null // not created (reported by the app)
  const write = _carried_write() // the command's intent, before the wait for the save
  const saved = await _wait_for_save(item, wait)
  if (!_exists(item.id)) return null // deleted meanwhile
  if (!saved) alert(`cannot delegate ${item.name}: not saved after ${wait / 1000}s; delegate it once it is`)
  else await _delegate(item, write)
  return null
}

// wait for the item's saved id (the id a command names), polling as the widget's detect_save
// task does; false once the wait runs out or the item is gone
async function _wait_for_save(item, wait = SAVE_WAIT_MS, poll = SAVE_POLL_MS) {
  const deadline = Date.now() + wait
  while (!item.saved_id) {
    if (!_exists(item.id) || Date.now() >= deadline) return false
    await new Promise(resolve => setTimeout(resolve, poll))
  }
  return true
}

// => /takeback [item]
// take `item` (default: the targeted item) back from the vault agent
async function _on_command_takeback(args, name) {
  const item = _command_target(name, '/takeback')
  // handled, it returns nothing: the box is cleared, as after /delegate
  if (!item || !(await _takeback(item))) return `/takeback ${args}`
}


// ---- desktop notifications (the vault's notes/design/mind_task_agents.md 2.7, 2026-10-03) ----

// the snippet's VISIBLE text: without its hidden tags (#_…, hidden everywhere else in the app; a
// task's route tag is not part of what the owner wrote) and without the grammar view's
// inert-region tokens (⟦…⟧: the agent's answers and plans read as tokens)
function _visible(text) {
  return text.replace(/(^|\s)#_[^#\s<>&?!,.;:"'`(){}\[\]]+/g, '$1').replace(/⟦[^⟧]*⟧/g, '')
}

// the reasons that wait on the owner (the default set; their notification stays on screen until
// clicked): the hand-back reasons, `done` included since the todo then waits to be closed,
// `reply`, a bridge reply on a vault or task chat (the owner's ask of 2026-10-04), and `item`, an
// item an agent created or edited with the item tool (the owner's ask of 2026-11-23); then the
// other reasons an owner may add (their notification shows for the shell's default; `all` names
// every one)
const NOTIFY_ATTENTION = ['question', 'blocked', 'proposal', 'budget', 'done', 'reply', 'item']
const NOTIFY_REASONS = [...NOTIFY_ATTENTION, 'interrupted', 'taken', 'checkin']
const NOTIFIER_KEY = 'mindpage_todoer_notifier' // localStorage: the device's elected window
const NOTIFIER_STALE_MS = 5 * 60 * 1000 // an election not refreshed for this long is vacant
const NOTIFIER_REFRESH_MS = 60 * 1000 // the elected window's heartbeat, and its gesture stamps' spacing
const UNSNOOZE_SKEW_MS = 60 * 1000 // a snooze that ended this close before its time ended by it (the devices' clocks differ)
const ITEM_STAMP_MAX_AGE_MS = 10 * 60 * 1000 // an agent write stamp further than this from this device's clock (either direction) never notifies
const NOTIFY_CLICK_TYPE = 'mindpage:notificationclick' // app service-worker contract: click relay
const NOTIFY_CLICK_QUERY = 'mindpage:notificationclick:query' // app service-worker contract: side-effect-free window discovery
const NOTIFY_CLICK_TALK_TYPE = 'mindpage:notificationclick:talk' // app service-worker contract: background talk click
const NOTIFY_CLICK_TALK_QUERY = 'mindpage:notificationclick:talk:query' // app service-worker contract: background talk discovery
const NOTIFY_CLICK_DONE_TYPE = 'mindpage:notificationclick:done' // app service-worker contract: background done click
const NOTIFY_CLICK_DONE_QUERY = 'mindpage:notificationclick:done:query' // app service-worker contract: background done discovery
const NOTIFY_CLICK_BELL_TYPE = 'mindpage:notificationclick:bell' // app service-worker contract: background clear-bell click
const NOTIFY_CLICK_BELL_QUERY = 'mindpage:notificationclick:bell:query' // app service-worker contract: background clear-bell discovery
const NOTIFY_CLICK_SNOOZE_TYPE = 'mindpage:notificationclick:snooze' // app service-worker contract: live focusing snooze click
const NOTIFY_CLICK_SNOOZE_QUERY = 'mindpage:notificationclick:snooze:query' // app service-worker contract: live focusing snooze discovery
const _NOTIFY_WAIT_RE = /^[ri]:[0-9a-f]{1,8}:[0-9a-f]{1,8}$/
const _NOTIFY_TODO_TAG = String.fromCharCode(35) + 'todo'
const NOTIFY_CLICK_STATUS = 'mindpage:notificationclick:status' // app service-worker contract: discovery answer (showing, canHandle)
const NOTIFY_CLICK_RELAY = 'mindpage:notificationclick:relay' // app service-worker contract: confirmed worker event
const NOTIFY_CLICK_READY = 'mindpage:notificationclick:ready' // app service-worker contract: drain pending clicks
const NOTIFY_CLICK_RECEIVED = 'mindpage:notificationclick:received' // app service-worker contract: acknowledge click receipt
const NOTIFY_SW_WAIT_MS = 1500 // short wait for an active service worker before falling back to new Notification

// => /notify [on [reason...]|off [reason...]|test [item]]
// desktop notifications for what waits on you: todos, replies, an agent's writes
// | `/notify` | the setting, and this device's permission
// | `/notify on` | on for what waits on you (a custom set is reset); asks the permission
// | `/notify on reason...` | adds reasons, or `all`, to the set (from off: to the seven); extra ones: `interrupted`, `taken`, `checkin`; asks too
// | `/notify off reason...` | removes reasons
// | `/notify off` | off on every device
// | `/notify test` | shows one
// | `/notify test item` | a sample for that item, five seconds later
async function _on_command_notify(args) {
  const parsed = _parse_notify(args)
  if (parsed.error) {
    alert(`/notify: ${parsed.error}`)
    return `/notify ${args}`
  }
  // a handled command returns nothing: the app then clears the box (a null return would leave the
  // command in it; the owner, 2026-10-05); a refused word returns the command, which stays
  const store = _todoer._global_store
  if (parsed.status) {
    alert(`notifications: ${_notify_text(store.notify)}; this device: ${_notify_permission()}`)
    return
  }
  if (parsed.test) {
    if (_notify_permission() != 'granted') alert(`notifications: this device's permission is ${_notify_permission()} (/notify on asks for it)`)
    else if (parsed.name) {
      const item = _item(parsed.name, { silent: true })
      if (!item) {
        alert(`/notify: no item is named ${parsed.name}`)
        return `/notify ${args}`
      }
      // (an item deleted during the wait shows nothing, and neither does a page whose account was
      // left meanwhile: a refusal's alert is for a browser that refused)
      setTimeout(() => {
        const live = _item(item.id, { silent: true })
        if (!live || _notify_account_left()) return
        void Promise.resolve(_notify_test(live)).then(step => void (step == 'notify' || alert('notification refused by the browser')))
      }, NOTIFY_TEST_DELAY_MS)
    } else if (!(await _notify_show({ reason: 'question', shown: '#todo [question] a test of the desktop notifications', label: null, parent: null, id: 'test', item: null }, () => { window.focus(); try { if (typeof window._focus == 'function') window._focus() } catch (e) {} }))) alert('notification refused by the browser')
    return
  }
  // this device's permission is asked from the command's own gesture (the browser prompts only
  // then), the setting saved meanwhile: it is the account's, the permission each device's own
  const asked = parsed.on && _notify_permission() == 'default' ? Notification.requestPermission() : null
  const setting = _notify_setting(store.notify, parsed)
  if (setting) store.notify = setting
  else delete store.notify
  _todoer.save_global_store({ invalidate_elem_cache: false })
  if (parsed.off) {
    alert(`notifications: ${_notify_text(setting)}`)
    return
  }
  const permission = asked ? await asked : _notify_permission()
  alert(`notifications: ${_notify_text(store.notify)}; this device: ${permission}` + (permission == 'denied' ? ' (allow notifications for this site in the browser, then /notify on again)' : ''))
}

// the words of /notify: nothing (the status), `on [reason...]`, `off [reason...]`, `test` alone
// or with one item's name; the reasons validated (`all` names every one): {status} |
// {on, reasons} | {off, reasons} | {test} | {test, name} | {error}, `reasons` the named ones
// (every one for `all`), or null when none was named
function _parse_notify(args) {
  const [word, ...rest] = String(args ?? '').trim().split(/\s+/).filter(w => w)
  if (!word) return { status: true }
  if (word == 'test') return rest.length > 1 ? { error: "test takes one item's name at most" } : rest.length ? { test: true, name: rest[0] } : { test: true }
  if (word != 'on' && word != 'off') return { error: `unknown word ${word} (usage: /notify [on [reason...]|off [reason...]|test [item]])` }
  const unknown = rest.filter(r => r != 'all' && !NOTIFY_REASONS.includes(r))
  if (unknown.length) return { error: `unknown reason ${unknown.join(', ')} (one of ${NOTIFY_REASONS.join(', ')}, or all)` }
  const reasons = rest.includes('all') ? NOTIFY_REASONS : rest.length ? [...new Set(rest)] : null
  return { [word]: true, reasons }
}

// the setting after a /notify word over the current one: `on` alone the default set (the
// attention reasons), `on <reasons>` the current set (the default when off) plus the named ones,
// `off <reasons>` the current set minus the named ones, `off` alone none; the reasons kept in
// their canonical order; null for none left
function _notify_setting(current, parsed) {
  if (parsed.off && !parsed.reasons) return null
  const base = current?.reasons?.length ? current.reasons : NOTIFY_ATTENTION
  let reasons
  if (parsed.on) reasons = parsed.reasons ? [...base, ...parsed.reasons] : NOTIFY_ATTENTION
  else reasons = (current?.reasons ?? []).filter(r => !parsed.reasons.includes(r))
  reasons = NOTIFY_REASONS.filter(r => reasons.includes(r))
  return reasons.length ? { reasons } : null
}

const _notify_text = setting => (setting?.reasons?.length ? `on for ${setting.reasons.join(', ')}` : 'off')
// this device's notification permission: granted, denied, default, or unsupported (no API)
const _notify_permission = () => (typeof Notification == 'undefined' ? 'unsupported' : Notification.permission)

// the projection facts a notification keys on: possession, reason, epoch and the count of
// resurfacings published (`surfaced`, the bridge's since 2026-10-03: a hand-back advances the
// epoch, a check-in the count, so a project's second question under one epoch is told apart; a
// projection from an older bridge carries no count and reads as before); a stats refresh or the
// widget's own save changes none of them; '' without a projection. A bridge repair restores the
// authoritative fields: against a current projection it changes nothing, but where an older
// store delivery had rolled this tab's view back it restores a key already notified, which
// alerts again (duplicate suppression is a backfill)
function _state_key(state) {
  return state ? `${state.held ?? ''}:${state.reason ?? ''}:${state.epoch ?? ''}:${state.surfaced ?? ''}` : ''
}

// one decision for a todo whose projection this tab compares (the setting's reasons, the seen
// record against the current one, the row's list, the reason, this device's permission):
// 'notify', or the cause of the skip
function _notify_step({ setting, prev, key, list, reason, permission, checkin = false, dnd = false }) {
  if (!setting?.reasons?.length) return 'off'
  if (prev === key) return 'unchanged'
  if (checkin) return _notify_gate({ setting, reason: 'checkin', permission, dnd })
  if (list != 'main') return 'not in the main list'
  return _notify_gate({ setting, reason, permission, dnd })
}

// whether a todo's change from the record this tab held of it (_seen_record) is a check-in: it is
// the agent's, in the delegated list, and its count of times it came up (`surfaced`) went up. The
// agent goes on working, so nothing waits on the owner: the reason `checkin` is one an owner adds
// (`/notify on checkin`), never part of the default set. A todo this tab had no record of, or
// held no projection of (its first one then says how often it came up BEFORE), is none
function _checked_in(prev, state, list) {
  if (state?.held != 'agent' || list != 'delegated' || typeof prev != 'string') return false
  const held = prev.split('|')[0] // the state this tab held of it; empty when it held no projection
  if (!held) return false // a first projection (a tab started from its cache) tells nothing new
  return state.surfaced > Number(held.split(':')[3] || 0)
}

// the checks every notification shares: the setting on and naming the reason, this device's
// permission granted; 'notify', or the cause of the skip
function _notify_gate({ setting, reason, permission, dnd = false }) {
  if (dnd) return 'dnd'
  if (!setting?.reasons?.length) return 'off'
  if (!setting.reasons.includes(reason)) return `reason ${reason ?? 'none'}`
  if (permission != 'granted') return `permission ${permission}`
  return 'notify'
}

// the chat delimiters as chat.js parses them (system, user, agent, _agent, tool, in any case; an
// optional argument; spaces allowed), at a line start. The opener is ESCAPED for the app, whose
// macro pass reads this item's whole text, code included (an unescaped opener here was evaluated
// as a macro at the item's render and threw, 2026-10-04); a regex reads `\<` as `<`
const CHAT_DELIMITER = /^ *\<< *(system|user|_?agent|tool)(?: *\(([^\n]*)\))? *>>/gim

// the bridge's attribution as an agent turn's argument (`vault/<persona> · …`: the publisher
// footer of lib/mindpage_inert_bridge.py on a reply, the child attribution of
// lib/mindpage_chat_children.py on an item a reply created, whose shape has varied); the web
// responder's turns carry another attribution
const REPLY_FOOTER = /^['"]vault\//

// the bridge's replies among a chat's turns, read from the GRAMMAR VIEW (`item.read()`: an inert
// body is an opaque token there, so a delimiter quoted inside a reply is no turn; the raw text
// keeps such quotes verbatim), one forward pass: a REPLY is an agent turn with the bridge's
// attribution (REPLY_FOOTER) that FOLLOWS a user turn of the same item (an answer to the owner;
// an item a reply created opens with the agent's turn and no user turn, so it is no reply
// whatever its attribution's shape: the owner, 2026-10-05, a reply with children notifies for
// the parent alone); the count, the last reply's attribution (a replacement under the same count
// is told apart by its run id) and whether the chat's last turn is a reply (one the owner has not
// answered yet); {replies, last, footer}
function _vault_replies(view) {
  let replies = 0
  let footer = ''
  let last = false
  let asked = false // a user turn seen
  for (const m of String(view ?? '').matchAll(CHAT_DELIMITER)) {
    const role = m[1].toLowerCase()
    const argument = (m[2] ?? '').trim()
    if (role == 'user') asked = true
    if (role == 'agent' && asked && REPLY_FOOTER.test(argument)) {
      replies++
      footer = argument
      last = true
    } else last = false
  }
  return { replies, last, footer }
}

// the first text line of the last inert region in a chat's raw text, as written (the bridge's
// reply body in its canonical frame; the escaping of lib/mindpage_inert.py keeps a body line
// from closing the frame early); '' without one. The ordinary case, not a guarantee: an opener
// line quoted inside a body is not escaped and would start the preview after it, and an inline
// opener followed by a newline gives no preview (a framing-aware extraction is a backfill)
function _reply_raw(text) {
  const raw = String(text ?? '')
  const open = raw.lastIndexOf('<!--inert-->\n')
  if (open < 0 || (open > 0 && raw[open - 1] != '\n')) return ''
  const start = open + '<!--inert-->\n'.length
  const close = raw.indexOf('\n<!--/inert-->', start)
  const body = raw.slice(start, close < 0 ? raw.length : close)
  return body.split('\n').find(l => l.trim()) ?? ''
}

// the first text line of the last inert region (_reply_raw), shortened; '' without one
// (`raw`, when already extracted, avoids reading the item's text a second time)
function _reply_line(text, raw = _reply_raw(text), limit = 120) {
  const clean = raw.replace(/\s+/g, ' ').trim()
  return clean.length > limit ? clean.slice(0, limit - 1).trimEnd() + '…' : clean
}

// a chat's text change compared with the bridge replies this tab last saw in it (the baseline
// at welcome, then every change, local ones included: a typed turn or a truncation moves the
// baseline and shows nothing, so the replacement a rerun publishes is one more reply again):
// one more reply, or a replacement with another attribution under the same count, that is the
// chat's last turn notifies from the elected window under the setting's `reply` (the owner's
// ask of 2026-10-04: a response on a vault chat or a task chat); the owner's answer from another
// device arrives remote and ends the turn, so nothing shows; returns the step
function _notify_reply(item, remote = true) {
  const seen = _todoer.store.reply_seen
  if (!seen) return 'baseline'
  const dnd = _dnd_on()
  const { replies, last, footer } = _vault_replies(item.read())
  const prev = seen[item.id] ?? { replies: 0, footer: '' }
  seen[item.id] = { replies, footer, last }
  if (!remote) return 'local'
  if (replies < prev.replies || replies == 0) return 'unchanged'
  if (replies == prev.replies && footer == prev.footer) return 'unchanged'
  if (!last) return 'answered' // the owner answered it elsewhere already
  const step = _notify_gate({ setting: _todoer._global_store.notify, reason: 'reply', permission: _notify_permission(), dnd })
  if (step != 'notify') return step
  if (!_notifier_elected()) return 'another window'
  const shown = item.label || _visible(String(item.text ?? '').split('\n')[0] ?? '')
  const facts = { reason: 'reply', shown, label: null, parent: null, id: item.saved_id ?? item.id, body: _reply_line(item.text, undefined, 500), wait: _wait_key({ replies, footer }) }
  return _notify_result(_notify_show(facts, () => _notify_click(item.id), undefined, { automatic: true }))
}

// the question of a chat that became a todo. Where a todo's row would show nothing but the item's
// name and the tag (a prefix snippet that is the label, a state marker and the tag: the tag was
// written after the name, and the chat's turns follow on their own lines), the row adds the start
// of the item's first user turn: `raw` is that stretch as the item's text holds it (selecting the
// row marks it on the item for editing: the app finds a selection in the text), capped as a snippet is (200
// characters, cut at the next whitespace), and `more` says the turn goes on past it. The turns
// are read from the GRAMMAR VIEW (a delimiter quoted inside a reply is no turn), up to the next
// turn or the first inert region. null for a row that shows more than a name, an unnamed item, an
// item without a user turn or with an empty one
function _row_question(item, snippet, read_view = undefined) {
  const label = String(item.label ?? '').toLowerCase()
  const bare = _visible(snippet).replace(/\s+/g, ' ').trim().toLowerCase()
  if (!label || !bare.startsWith(label + ' ')) return null
  if (!/^(?:\[[a-z]+\] )?#todo$/.test(bare.slice(label.length + 1))) return null
  const view = String((read_view !== undefined ? read_view : item.read()) ?? '')
  let start = -1
  let end = view.length
  for (const m of view.matchAll(CHAT_DELIMITER)) {
    if (start >= 0) {
      end = m.index
      break
    }
    if (m[1].toLowerCase() == 'user') start = m.index + m[0].length
  }
  if (start < 0) return null
  let raw = view.slice(start, end)
  const token = raw.indexOf('⟦')
  if (token >= 0) raw = raw.slice(0, token)
  raw = raw.trim()
  if (!raw) return null
  const cutoff = raw.length > 200 ? raw.substr(200).search(/\s/) : -1
  return cutoff < 0 ? { raw, more: false } : { raw: raw.substr(0, 200 + cutoff), more: true }
}

// where a chat-todo's question (`raw`, of _row_question) stands in the item's RAW text, as
// [start, end], or null. The first user turn is found in the grammar view, and its place is
// carried into the raw text by the grammar's own edit: a mark written into the view comes out
// where it belongs, past every inert region before it (a chat the bridge created opens with
// one). The stretch found there must be the question itself, else there is no place
function _question_range(item, raw) {
  const MARK = '@@todoer question@@'
  const text = String(item.text ?? '')
  if (text.includes(MARK)) return null
  let marked
  try {
    marked = window._grammar?.edit?.(text, view => {
      const turn = [...view.matchAll(CHAT_DELIMITER)].find(m => m[1].toLowerCase() == 'user')
      if (!turn) return view
      const start = view.length - view.slice(turn.index + turn[0].length).trimStart().length
      return view.slice(0, start) + MARK + view.slice(start)
    })
  } catch (e) {
    return null // the grammar refused the mark
  }
  const at = typeof marked == 'string' ? marked.indexOf(MARK) : -1
  return at >= 0 && text.slice(at, at + raw.length) == raw ? [at, at + raw.length] : null
}

const _wait_key = seen => `${seen.replies}|${seen.footer}`
const _item_wait_key = entry => `item|${entry.at}|${entry.hash}`
// the valid agent write stamp for an item from the todoer store's `_agent.wrote`, or null
function _item_stamp(item) {
  const id = item?.saved_id ?? item?.id
  if (!id) return null
  const wrote = _item_writes()
  const entry = wrote && Object.prototype.hasOwnProperty.call(wrote, id) ? wrote[id] : null
  if (!entry || typeof entry != 'object' || Array.isArray(entry)) return null
  if (typeof entry.at != 'number' || !Number.isFinite(entry.at) || typeof entry.hash != 'string' || !entry.hash) return null
  return entry
}
const _wait_key_of = (item, waits) => (waits == 'item' ? _item_wait_key(_item_stamp(item)) : _wait_key(_todoer.store.reply_seen[item.id]))
// a short mark of a reply's key (32-bit FNV-1a, hex), for the baseline of replies (rows_base)
function _key_mark(key) {
  let hash = 0x811c9dc5
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16)
}
// what an item that is not a todo waits on the owner for, or null. `reply`: a chat whose LAST turn
// is a bridge reply (this tab's record of it, _notify_reply) that the owner has not cleared
// (_cleared: kept in the item's own synced store, as its snooze is, so a row cleared on one
// device goes on the others). The owner's own answer in the chat ends it (the reply is no longer
// the last turn), and a later reply shows the row again. A reply that was its chat's last turn
// when the list began (_rows_start) does not show. `item`: an item that an agent wrote (a stamp in
// the todoer store's `_agent.wrote` past `items_base`, while the page's item is at the stamped
// hash and the stamp has not been cleared; no age limit). A chat waiting both ways shows `reply`
function _waits(item) {
  if (!item) return null
  const id = item.saved_id ?? item.id
  let cleared = null
  const seen = _todoer.store.reply_seen?.[item.id]
  if (seen?.replies && seen.last) {
    const base = _todoer._global_store?.rows_base
    if (base) {
      const key = _wait_key(seen)
      if (base[id] != _key_mark(key)) {
        cleared = _cleared(item)
        if (!cleared.includes(key)) return 'reply'
      }
    }
  }
  if ((item.tags_visible ?? item.tags)?.includes('#todo')) return null
  const entry = _item_stamp(item)
  if (!entry) return null
  const base = _todoer._global_store?.items_base
  if (!base) return null // this kind has not begun in the account
  if (Object.hasOwn(base, id) && Number.isFinite(base[id]) && !(entry.at > base[id])) return null // it stood when this kind began
  if (typeof item.hash != 'string' || item.hash !== entry.hash) return null // edited since, or not at the stamped version
  const key = _item_wait_key(entry)
  return (cleared ?? _cleared(item)).includes(key) ? null : 'item'
}

// the waiting keys of an item that the owner has cleared (_wait_key for replies in `cleared`,
// _item_wait_key for write stamps in sibling `cleared_items`), from the item's own store: the
// four most recently ADDED distinct keys of EACH kind that this tab has seen there (_clear_waiting
// writes reply keys to `cleared` alone so older tabs keep master's field intact, and writes stamp
// keys to `cleared_items`; a fifth of the same kind puts its oldest out, a repeated clear does
// not move its key). With one key that each clear replaced, a row drawn from an older text put
// its own key over the clear of a newer reply that had come from another device before that
// reply's text (the app can hold a text back while a save of its own is pending), and the newer
// reply came up again. A store is written whole, so a clear this tab has not seen can still be
// lost to its write. Reading covers both fields, a legacy single string in `cleared` (the list's
// first versions), and mixed arrays written in `cleared` by preview builds
function _cleared(item) {
  const todoer = item?._global_store?._todoer
  const kept = todoer?.cleared
  const replies = Array.isArray(kept) ? kept : kept ? [kept] : []
  const items = Array.isArray(todoer?.cleared_items) ? todoer.cleared_items : todoer?.cleared_items ? [todoer.cleared_items] : []
  return [...replies, ...items]
}

// the parts of such an item's row: `[name, line, raw]` — its name when it has one, its first line
// (for `reply`, the reply's first line, or the item's own first line when unnamed without one; for
// `item`, the name and clipped body for a uniquely named item, or the desktop notification's shaped
// 80-char line via `_notify_line` for an unnamed item), and for `reply` the raw first line read
// once via `_reply_raw` (`null` for `item`)
function _waiting_parts(item, kind = 'reply') {
  if (kind == 'item') {
    const { shown, body } = _item_preview(item)
    const named = typeof item.name == 'string' && item.name.startsWith('#') && item.name.toLowerCase() != '#todo'
    return named ? [shown, body, null] : ['', _notify_line(shown), null]
  }
  const raw = _reply_raw(item.text)
  const line = _reply_line(item.text, raw)
  return item.label ? [item.label, line, raw] : ['', line || _visible(String(item.text ?? '').split('\n')[0] ?? ''), raw]
}

// clears such an item's row (the bell's click, a drop on the done bin): what the row SHOWED
// (`key`) joins the item's cleared keys — reply keys in `cleared` (master's field, append and
// last four) and write-stamp keys (`item|...`) in sibling `cleared_items` (last four). When a
// clear writes the store, both kinds already seen are carried forward and any stamp keys found in
// a preview mixed `cleared` array move to `cleared_items`. A newer reply or stamp that arrived
// while the row was held or dragged has another key and goes on waiting. False when nothing to clear
function _clear_waiting(item, key) {
  if (!item || !key) return false
  const kept = _cleared(item)
  // (reading global_store saves the store: only where there is a key to add)
  if (kept.includes(key)) return true
  const uniq = [...new Set(kept)]
  const is_item = k => typeof k == 'string' && k.startsWith('item|')
  const reply = uniq.filter(k => !is_item(k))
  const stamp = uniq.filter(is_item)
  if (is_item(key)) stamp.push(key)
  else reply.push(key)
  const store = (item.global_store._todoer ??= {})
  if (reply.length) store.cleared = reply.slice(-4)
  else delete store.cleared
  if (stamp.length) store.cleared_items = stamp.slice(-4)
  return true
}

// the list's start in the account: the baselines that keep the past out of it, in the todoer
// item's own store. `rows_base` holds, for every chat whose last turn was a bridge reply then, a
// mark of that reply's key: a reply waits by its OWN key, so an old chat that is selected or
// edited later (the app moves an item's time then) stays out, and a new reply on it comes in.
// What it covers is a reply that was its chat's LAST turn then: an old reply under a later turn
// of the owner's has no mark, and shows if that turn is taken out again. A mark is 32 bits: a
// replacement reply whose key has the same mark as the one before it on the same chat would
// stay out (about one chance in four billion per replacement, if the marks spread evenly).
// `bells_base` holds every todo's count of the times it had come up (_bells_now). `items_base`
// holds every valid agent write stamp's time from `_agent.wrote` (_items_now). Written in one
// save, by a tab that lacks any of them, only from a server-confirmed, currently served corpus
// past a resume hold (the order save's rule, _order_save_step: a store is written whole from this
// tab's copy); two tabs that start together can both write, each from its own view. An account
// that ran the list's first versions has `rows_since` (a time) and no `rows_base`: what waited
// under their rule (a chat changed after that time, its reply not cleared) goes on waiting, the
// rest becomes the baseline. Whether the baselines stand
function _rows_start() {
  const kept = _todoer._global_store
  if (kept.rows_base && kept.bells_base && kept.items_base) return true
  if (!_corpus_current(window) || _held()) return false
  const store = _todoer.global_store // one save for all of it
  const since = store.rows_since
  store.rows_base ??= _rows_now((item, key) => since > 0 && item.time > since && !_cleared(item).includes(key))
  store.rows_since ??= Date.now()
  store.bells_base ??= _bells_now()
  store.items_base ??= _items_now()
  return true
}

// the mark of every chat's unanswered bridge reply as this tab holds it (its records exist from
// the notifier's welcome on), by saved id, less those that `waiting` says go on waiting
function _rows_now(waiting) {
  const base = {}
  each(_items(), item => {
    const seen = _todoer.store.reply_seen?.[item.id]
    if (!seen?.replies || !seen.last) return
    const key = _wait_key(seen)
    if (!waiting(item, key)) base[item.saved_id ?? item.id] = _key_mark(key)
  })
  return base
}

// every todo's count of the times it came up for the owner, as the bridge publishes it
// (`surfaced` in the projection), by saved id: the baseline of the todos' bells (_bell)
function _bells_now() {
  const base = {}
  each(_items(), item => {
    const count = item.tags.includes('#todo') ? _task_state(item)?.surfaced : 0
    if (count > 0) base[item.saved_id ?? item.id] = count
  })
  return base
}

// every valid agent write stamp in the todoer store's `_agent.wrote` when this kind begins, by
// saved id (`at`): the baseline of agent-written items' rows (`items_base`)
function _items_now() {
  const base = {}
  const wrote = _item_writes()
  if (!wrote) return base
  for (const id of Object.keys(wrote)) {
    const entry = _item_stamp({ saved_id: id })
    if (entry) base[id] = entry.at
  }
  return base
}

// a todo's bell. The bridge counts every time a todo comes up for the owner (`surfaced`: a
// hand-back, a check-in), and the owner's clear is the count it stood at, kept in the todo's own
// store (`_todoer.bell`), so it holds on every device. The bell shows while the count is past the
// clear and past the baseline taken when the bells began in the account (`bells_base` in the
// #todoer item's store: nothing of the past rings). It does not follow the todo's marker: a
// check-in's marker goes back to working at the agent's next turn, the bell stays until its
// click, or until the owner delegates the todo again (_delegate clears it). Its kind is the
// reason of a todo that waits in the main list (an owner-held one; a project that asks, is
// blocked or out of budget), else `checkin`: the one way an agent-held todo comes up. A todo the
// owner took back is their own act: no bell; null for none
function _bell(item, state = _task_state(item), list = _list_of(item, state)) {
  const count = state?.surfaced
  const base = _todoer._global_store?.bells_base
  if (!(count > 0) || !base) return null
  const seen = Math.max(item._global_store?._todoer?.bell ?? 0, base[item.saved_id ?? item.id] ?? 0)
  if (!(count > seen)) return null
  // an agent's todo: a project that waits in the main list rings by its reason, any other came
  // up by a check-in. The owner's: its reason where it waits in the main list; in the delegated
  // list (a bound child's proposal under its project's standing /land) it is its project's to
  // handle, and a todo the owner took back is their own act: no bell
  if (state.held == 'agent') return list == 'main' && state.project && ['question', 'blocked', 'budget'].includes(state.reason) ? state.reason : 'checkin'
  return list != 'main' || !state.reason || state.reason == 'taken' ? null : state.reason
}

// clears a todo's bell (its click, a new delegation): the count the owner SAW (`count`: the one
// the bell showed, or the one that stood at the delegation's gesture; always given) is recorded
// in the todo's own store, so a time it came up meanwhile still rings; a later clear this tab
// holds is left standing. False where there was no count to see
function _clear_bell(item, count) {
  if (!(count > 0)) return false
  const store = (item.global_store._todoer ??= {}) // reading global_store saves the store
  if (!(store.bell >= count)) store.bell = count
  return true
}

// DO NOT DISTURB (this device only; switch `{ on, at }` alone in `localStorage` keyed by account;
// only `_dnd_toggle` writes it). Subscribes to `storage` before its first read and compares raw
// strings on each decision pass (parsing only when changed). On write failure, state stays in
// memory for this window alone and later `storage` events do not clear it; fixed views skip it.
const DND_KEY = 'mindpage_todoer_dnd'
const _dnd_storage_key = () => (typeof window != 'undefined' && window._user?.uid ? `${DND_KEY}:${window._user.uid}` : DND_KEY)
const _dnd_has = (set, item) => set.has(String(item.id)) || (item.saved_id != null && set.has(String(item.saved_id)))
const _dnd_can_wait = () => !_notify_fixed_view()
const _dnd_waited = todoer => !!todoer?.wake && typeof todoer.wake == 'object' && todoer.wake.by == 'wait' && typeof todoer.unsnoozed == 'number' && todoer.wake.at === todoer.unsnoozed
const _dnd_schedule_render = () => (typeof Sortable != 'undefined' && Sortable.dragged ? setTimeout(_rerender_todoer_widgets) : _rerender_todoer_widgets())
function _dnd_pending_takeback(item, state = _task_state(item)) {
  const pending = item ? _pending_commands()[item.id] : null
  return !!pending && pending.kind == 'takeback' && !state?.acked?.[pending.id]
}
// whether a started drag's release point disagrees with the container holding the row:
// refuses when any mounted widget's painted orange banner is under the pointer and did not
// accept the row, or when this widget's orange row accepted it and the pointer is outside
// its painted banner (including a zero-area banner). Missing coordinates defer to the target
function _dnd_release_refused(e, dnd_row) {
  const ev = e?.originalEvent
  const pt = ev?.changedTouches?.[0] ?? ev
  const x = pt?.clientX
  const y = pt?.clientY
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  const to = e?.item?.parentElement ?? e?.to
  const widgets = typeof _mounted_lists == 'function' ? _mounted_lists() : []
  let hit = false
  for (const w of widgets) {
    const row = w._dnd_row
    if (row?.parentElement != w) continue
    const banner = [...(row.children ?? [])].find(el => el.classList?.contains('list-item'))
    const r = banner?.getBoundingClientRect?.()
    if (!r || !Number.isFinite(r.left) || !Number.isFinite(r.right) || !Number.isFinite(r.top) || !Number.isFinite(r.bottom) || !(r.width > 0) || !(r.height > 0)) continue
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
      if (row == to) return false
      hit = true
    }
  }
  return hit || (!!dnd_row && to == dnd_row)
}
// whether a bin drop should be cancelled because the release's x is at or left of the dragging
// list's right edge (list wins where a bin's reach overlaps it at small zoom), or lies outside the
// holding bin's live span widened by Sortable's 5 px default emptyInsertThreshold: empty bins take
// a row synchronously while the list lags (50 ms timer, 150 ms animation), and once a bin holds the
// row a pointer beyond every bin's reach (below the strip, in a gap) hands it to no other bin.
// Checked in x alone from live rects in onUnchoose while .dragging still holds the strip layout;
// missing coords defer, zero-width skipped. A cancelled touch is refused in onUnchoose itself.
// Within those 5 px outside the holder a release inside another bin's live span is refused too: at
// a small zoom the gap between two bins is narrower than the reach, and the neighbour's column wins
function _bin_release_refused(e, bins, list) {
  const to = e?.item?.parentElement ?? e?.to
  const bs = Object.values(bins)
  if (!to || !bs.includes(to)) return false
  const ev = e?.originalEvent
  const x = (ev?.changedTouches?.[0] ?? ev)?.clientX
  if (!Number.isFinite(x)) return false
  const lr = list?.getBoundingClientRect?.()
  if (lr && Number.isFinite(lr.right) && lr.width > 0 && x <= lr.right) return true
  const br = to.getBoundingClientRect?.()
  if (!br || !Number.isFinite(br.left) || !Number.isFinite(br.right) || !(br.width > 0)) return false
  if (x < br.left - 5 || x > br.right + 5) return true
  if (x >= br.left && x <= br.right) return false
  return bs.some(b => {
    if (b === to) return false
    const r = b?.getBoundingClientRect?.()
    return !!r && Number.isFinite(r.left) && Number.isFinite(r.right) && r.width > 0 && x >= r.left && x <= r.right
  })
}
function _dnd_watch() {
  if (typeof window == 'undefined' || window._todoer_dnd_watch || !window.addEventListener) return
  window._todoer_dnd_watch = true
  window.addEventListener('storage', e => { if (e.key === null || e.key === _dnd_storage_key()) _dnd_on_storage() })
}
function _dnd_sync(notify = true) {
  if (_notify_fixed_view()) return null
  _dnd_watch()
  const st = _todoer.store, k = _dnd_storage_key()
  if (st.dnd_mem && st.dnd_k === k) return st.dnd_val
  let raw = null
  try {
    raw = localStorage.getItem(k)
  } catch {
    return st.dnd_k === k ? st.dnd_val : null
  }
  const same = st.dnd_k === k
  if (same && raw === st.dnd_raw) return st.dnd_val
  let val = null
  try {
    const p = raw ? JSON.parse(raw) : null
    if (p && typeof p == 'object' && !Array.isArray(p) && typeof p.on == 'boolean' && typeof p.at == 'number' && Number.isFinite(p.at)) val = p
  } catch {}
  const prev = same ? st.dnd_val : null, off_at = same ? st.dnd_off_at : null
  st.dnd_k = k
  st.dnd_raw = raw
  st.dnd_val = val
  delete st.dnd_mem
  const released = (val && !val.on && same && val.at !== off_at) || (!val && !!prev?.on)
  if (val && !val.on) st.dnd_off_at = val.at
  else if (!same) delete st.dnd_off_at
  if (released && notify && !st.dnd_suppress) _dnd_finish_notify()
  return val
}
const _dnd_on = () => !!(_todoer.store?.dnd_suppress || _dnd_sync()?.on)
// saved ids across all configured mounted main lists on `widget_item`; returns null only on a
// list's first draw in this window when none of those configured main keys has a saved order
function _dnd_placed(widget_item, storage_key, prev_members) {
  const gs = widget_item._global_store?._todoer
  const keys = new Set([storage_key])
  const widgets = widget_item.elem ? widget_item.elem.querySelectorAll('.todoer-widget') : []
  for (const w of widgets) {
    if (w._delegated || w._snoozed) continue
    const spec = _widget_options(widget_item.store?.[w.id]?.options, false)
    if (!spec || spec.delegated || spec.snoozed) continue
    if (typeof spec.storage_key == 'string') keys.add(spec.storage_key)
  }
  let placed = null
  if (gs && typeof gs == 'object') {
    for (const k of keys) {
      if (!Object.hasOwn(gs, k)) continue
      const v = gs[k]
      if (typeof v != 'string' || !v) continue
      placed ??= new Set()
      for (const id of v.split(',')) {
        if (id) placed.add(id)
      }
    }
  }
  return placed ?? (prev_members ? new Set() : null)
}
// whether a main-list todo asks for attention under do-not-disturb
function _dnd_attention(item, state, list, pending) {
  if (pending?.kind == 'takeback') return false
  const todoer = item._global_store?._todoer
  const wake = todoer?.wake
  const matched = !!wake && typeof wake == 'object' && typeof todoer.unsnoozed == 'number' && wake.at === todoer.unsnoozed
  const by = matched ? wake.by : null
  if (by == 'owner') {
    const seen = typeof wake.surfaced == 'number' && Number.isFinite(wake.surfaced) ? wake.surfaced : 0
    const count = typeof state?.surfaced == 'number' && Number.isFinite(state.surfaced) ? state.surfaced : 0
    if (!(count > seen)) return false
  }
  if (_bell(item, state, list)) return true
  return by == 'timer'
}
// single item pass under suppression before leaving DND: advances todos, snoozes, items, replies
function _dnd_finish_notify() {
  _todoer.store.dnd_suppress = true
  try {
    const replies = _todoer.store.reply_seen
    each(_items(), item => {
      if (item.tags.includes('#todo')) _notify_change(item, { dnd: true })
      if (replies) {
        const { replies: count, last, footer } = _vault_replies(item.read())
        if (count) replies[item.id] = { replies: count, footer, last }
        else delete replies[item.id]
      }
    })
    _notify_items(true)
  } finally {
    delete _todoer.store.dnd_suppress
  }
}
function _dnd_on_storage() {
  const st = _todoer.store
  if (_notify_fixed_view() || (st.dnd_mem && st.dnd_k === _dnd_storage_key())) return
  _dnd_sync()
  _rerender_todoer_widgets()
}
function _dnd_row(count = 0) {
  const row = document.createElement('div')
  row.className = 'dnd-row'
  row.setAttribute('data-dnd', '1')
  row.setAttribute('data-dnd-count', String(count))
  row.setAttribute('_clickable', '')
  row.setAttribute?.('data-haptic', 'tap')
  row.title = `Do not disturb is on (${count ? `${count} waiting` : 'no rows waiting'}); click to turn off`
  const div = document.createElement('div')
  div.className = 'list-item'
  div.innerHTML = `<mark class="dnd">do not disturb</mark> ${count} waiting`
  row.onclick = e => (e.stopPropagation(), e.preventDefault(), _dnd_toggle(false))
  row.appendChild(div)
  return row
}
function _dnd_toggle(on = null) {
  if (_notify_fixed_view()) return false
  const cur = _dnd_sync(), next = on == null ? !cur?.on : !!on
  if (next === !!cur?.on) return false
  const st = _todoer.store, k = _dnd_storage_key()
  const val = { on: next, at: Math.max(Date.now(), (cur?.at ?? 0) + 1) }, raw = JSON.stringify(val)
  if (!next) {
    _dnd_finish_notify()
    st.dnd_off_at = val.at
  }
  st.dnd_k = k
  st.dnd_val = val
  try {
    localStorage.setItem(k, raw)
    st.dnd_raw = raw
    delete st.dnd_mem
  } catch {
    st.dnd_mem = true
  }
  _rerender_todoer_widgets()
  return true
}
// turns do-not-disturb on if off (unless require_on) and marks a current main-list todo
// to wait behind it in one save (not a snooze); returns false silently when refused
function _dnd_wait(ref, { require_on = false } = {}) {
  if (!_dnd_can_wait()) return false
  if (require_on && !_dnd_on()) return false
  const id = ref && typeof ref == 'object' ? ref.id : ref
  const item = id != null && id !== '' ? _item(id, { silent: true }) : null
  if (!item || _todo_list(item) != 'main' || _dnd_pending_takeback(item)) return false
  const store = (item.global_store._todoer ??= {})
  const at = Date.now()
  store.snoozed = 0
  store.unsnoozed = at
  store.wake = { by: 'wait', at }
  delete store.notify
  if (require_on || !_dnd_toggle(true)) _dnd_schedule_render()
  return true
}

// the map of item write stamps in `#todoer`'s own store (`_agent.wrote`), or null
function _item_writes() {
  const wrote = _todoer._global_store?._agent?.wrote
  return wrote && typeof wrote == 'object' && !Array.isArray(wrote) ? wrote : null
}

// what a reader sees of an item: the app's reading without hidden and removed sections, without
// HTML comments, and without hidden tags or inert-region tokens
function _item_visible(item) {
  const raw =
    typeof item.read == 'function'
      ? item.read('', { remove_hidden: true, remove_removed: true })
      : String(item.text ?? '')
  return _visible(String(raw ?? '').replace(/<!--[\s\S]*?-->/g, ''))
}

// title text (`shown`, passed to _notification_of) and body preview for an `[item]` alert:
// a unique label other than the bare `#todo` tag is the title and the first visible line after
// it is the body; otherwise the first visible line (without `#todo` and a state marker) is the
// title and the next visible line is the body, shortened to `limit` chars (default 120; notifications pass 500)
function _item_preview(item, limit = 120) {
  const visible = _item_visible(item)
  const clip = s => (s.length > limit ? s.slice(0, limit - 1).trimEnd() + '…' : s)
  const norm = s => s.replace(/\s+/g, ' ').trim()
  const unique = typeof item.name == 'string' && item.name.startsWith('#') && item.name.toLowerCase() != '#todo'
  if (unique) {
    const idx = visible.toLowerCase().indexOf(item.name.toLowerCase())
    const rest = idx >= 0 ? visible.slice(idx + item.name.length) : visible
    const line = rest.split('\n').find(l => l.trim()) ?? ''
    return { shown: item.name, body: clip(norm(line)) }
  }
  const lines = visible.split('\n').map(norm).filter(l => l)
  const first = lines.findIndex(l => _notify_line(l))
  const shown = first >= 0 ? lines[first].replace(/(^|\s)#todo(?=\s|$)/gi, '$1') : ''
  const body = first >= 0 ? clip(lines[first + 1] ?? '') : ''
  return { shown, body }
}

// one decision for an entry in `_todoer._global_store._agent.wrote` against what this tab has:
// 'no stamp' (missing/malformed), 'seen' (this tab already decided this id and at), 'stale'
// (at more than ten minutes from this device's clock in either direction), 'pending' (item not
// in the page yet, or its hash differs from the entry's — nothing recorded so a later trigger
// decides again), else the setting/permission gate ('notify' or its skip reason)
function _item_notify_step({ at, hash, prev, item_hash, now, setting, permission, dnd = false }) {
  if (typeof at != 'number' || !Number.isFinite(at) || typeof hash != 'string' || !hash) return 'no stamp'
  if (prev === at) return 'seen'
  if (Math.abs(now - at) > ITEM_STAMP_MAX_AGE_MS) return 'stale'
  if (dnd) return 'dnd'
  if (typeof item_hash != 'string' || item_hash !== hash) return 'pending'
  return _notify_gate({ setting, reason: 'item', permission, dnd })
}

// whether an agent's mark is on the item in this tab, or about to be (the vault's
// docs/mind_marks.md): the ring an agent puts on an item it is about to act on, which the #vault
// item shows from the bridge's listing. The owner's word on it: "no need to trigger notification
// for an item until it is finalized and the running indicator is removed". An agent's final
// write ends the mark and then stamps, but the two reach a tab through two stores, in either
// order, and the app calls the two items' hooks in an order of its own. So the alert goes by
// what the #vault item's controller has APPLIED: the list of marks it shows or is about to show
// (vault.md, vault_apply_marks: `acts`, by saved id, an item that has not arrived on the page
// yet among them). An alert that waits is decided again after the controller's word that its
// list is another (_notify_unmarked). An item that merely runs carries no mark, and a page
// whose #vault item shows no marks (an earlier one, none installed, a bridge that is not
// fresh) has an empty list or none
function _agent_marked(item) {
  const acts = typeof window != 'undefined' ? window._vault_sparkle?.acts : null
  return Array.isArray(acts) && acts.some(act => !!act && act.id === (item.saved_id ?? item.id))
}

// one entry in `_todoer._global_store._agent.wrote` compared with what this tab saw and holds:
// 'pending' records nothing so a later item arrival, store delivery or minute scan decides again;
// an alert that is due for an item an agent's mark is on (_agent_marked, asked only then) is
// 'marked': nothing is recorded as seen either, and the id is noted as waiting for its mark's
// end (`item_marked`, this tab's), which the #vault item's word decides again
// (_notify_unmarked), as does every trigger of a pending one, and noted no longer once it is
// decided otherwise, whatever the decision; every other decision records `at` as seen by this
// tab; 'notify' pops an alert from the device's elected window under `item`; returns the step
function _notify_item(id, item = null, dnd = null) {
  const seen = _todoer.store.item_seen
  if (!seen) return 'baseline'
  dnd ??= _dnd_on()
  const wrote = _item_writes()
  const entry = wrote && Object.prototype.hasOwnProperty.call(wrote, id) ? wrote[id] : null
  const at = entry && typeof entry == 'object' && !Array.isArray(entry) ? entry.at : null
  const hash = entry && typeof entry == 'object' && !Array.isArray(entry) ? entry.hash : null
  item ??= id && !String(id).startsWith('#') ? _item(id, { silent: true }) : null
  const step = _item_notify_step({
    at,
    hash,
    prev: seen[id],
    item_hash: item?.hash ?? null,
    now: Date.now(),
    setting: _todoer._global_store?.notify,
    permission: _notify_permission(),
    dnd,
  })
  // (a stamp that newer writes pushed out of the map while it waited is among those)
  const held = step == 'notify' && _agent_marked(item)
  if (held) (_todoer.store.item_marked ??= new Set()).add(id)
  else _todoer.store.item_marked?.delete(id)
  if (step == 'no stamp' || step == 'seen' || step == 'pending') return step
  if (held) return 'marked'
  seen[id] = at
  if (step != 'notify') return step
  if (!_notifier_elected()) return 'another window'
  const { shown, body } = _item_preview(item, 500)
  const facts = { reason: 'item', shown, label: null, parent: null, id: item.saved_id ?? item.id, body, wait: _item_wait_key({ at, hash }) }
  return _notify_result(_notify_show(facts, () => _notify_click(item.id), undefined, { automatic: true }))
}

// the alerts that wait for an agent's mark to end (_notify_item's 'marked'), decided again: the
// #vault item's controller says so on the window each time the list it applied is another
// (`vault-agent-marks`, heard since this tab's welcome: _start_notifier). The deciding waits for
// the end of that turn (a microtask): an update of the #vault item's code ends its controller,
// which says that it shows no mark, and makes the next, which shows the same marks again, all
// in one turn; the list is read when the turn has settled. With none waiting nothing is looked
// up
function _notify_unmarked() {
  const waits = _todoer.store.item_marked
  if (!waits?.size) return
  for (const id of [...waits]) _notify_item(id)
}

// every entry in `_todoer._global_store._agent.wrote` decided (the todoer's store hook and the
// notifier's minute scan); returns the count of alerts actually shown (a Promise<number> when
// any alert takes the async service-worker path, else a number synchronously)
function _notify_items(dnd = null) {
  if (!_todoer.store.item_seen) return 0
  dnd ??= _dnd_on()
  const wrote = _item_writes()
  if (!wrote) return 0
  let notified = 0
  const pending = []
  for (const id of Object.keys(wrote)) {
    const res = _notify_item(id, null, dnd)
    if (res == 'notify') notified++
    else if (res && typeof res.then == 'function') pending.push(res)
  }
  if (!pending.length) return notified
  return Promise.all(pending).then(results => notified + results.filter(r => r == 'notify').length)
}

// the list a todo belongs to (_task_list over its projection, this tab's pending command and its
// parent's projection)
function _list_of(item, state) {
  const parent_item = state?.parent ? _item(state.parent, { silent: true }) : null
  return _task_list(state, _pending_commands()[item.id], parent_item ? _task_state(parent_item) : null)
}

// what this tab records of a todo: its state key AND its list, so a row ENTERING the main list
// with an unchanged state (a bound child's proposal once its project's standing /land is gone;
// a child released by its project) is a change too
const _seen_record = (state, list) => `${_state_key(state)}|${list}`

// a todo's projection compared with what this tab last saw of it (the baseline at welcome, then
// every change observed): a change into a state the owner must act on, in the main list, notifies
// from the device's elected window (one notification per device: the window the owner used last,
// see _notifier_step) under a granted permission. Called from the store hook (prompt, before any
// render), from each row's render and from the notifier's minute scan (_scan_notify: a delivery
// the hook did not announce, see there), idempotent through the seen records; the todo's snooze
// is compared first (_notify_unsnooze, its own records), so a task's own notification from the
// same observation shows after it and replaces it (one tag per item); returns the step
function _notify_change(item, { state = _task_state(item), list = null, parent = null, dnd = null } = {}) {
  const seen = _todoer.store.notify_seen
  if (!seen) return 'baseline' // before the welcome: the baseline records what stands then
  dnd ??= _dnd_on()
  list ??= _list_of(item, state)
  _notify_unsnooze(item, { state, list, parent, dnd })
  const key = _seen_record(state, list)
  const prev = seen[item.id]
  seen[item.id] = key
  const checkin = _checked_in(prev, state, list)
  const step = _notify_step({ setting: _todoer._global_store.notify, prev, key, list, reason: state?.reason, permission: _notify_permission(), checkin, dnd })
  if (step != 'notify') return step
  return _notify_todo(item, checkin ? 'checkin' : state.reason, { state, list, parent })
}

// a todo's notification under `reason` from the device's elected window: the row's text, the
// body naming a labelled item and a child's parent, the click targeting the item; returns the
// step synchronously on the page path or a Promise<'notify' | 'refused'> on the worker path
function _notify_todo(item, reason, { state = null, list = null, parent = null } = {}) {
  if (!_notifier_elected()) return 'another window'
  if (parent == null && state?.parent) parent = _parent_of(state.parent)
  const snippet = _extract_todo_snippet(item)
  const shown = _visible(snippet ?? '').replace(/\s+/g, ' ')
  const own_list = _todo_list(item, snippet)
  const eff_list = own_list ? (list ?? own_list) : null
  const bell = reason == 'checkin' ? _notify_bell_count(state?.surfaced) : null
  const snooze = reason == 'unsnoozed' ? { snooze: _notify_snooze_id(item, state) } : null
  const facts = { reason, shown, label: item.label, parent, id: item.saved_id ?? item.id, list: eff_list, ...(bell ? { bell } : {}), ...snooze }
  return _notify_result(_notify_show(facts, () => _notify_click(item.id), undefined, { automatic: true }))
}

// a todo's snooze as the notifier records it: its snooze time while snoozed, else 0
const _snooze_record = item => item._global_store?._todoer?.snoozed || 0

// one decision for a todo's snooze (the snooze dialog's box is the todo's own opt-in: no /notify
// reason, this device's permission alone): the snooze this tab last saw (its time, 0 for none)
// against the todo's store now. 'notify' when that snooze ENDED BY ITS TIME (the sweep's
// unsnooze, on the primary instance: no earlier than UNSNOOZE_SKEW_MS before the time, since the
// devices' clocks differ) with the box's flag still set (the owner's own drag out of the snoozed
// list removes it) and the todo in the main list; an earlier end (a bridge hand-back, which
// keeps the flag: the task's own reason announces it) is no reminder; else the cause of the skip
function _unsnooze_step({ prev, snoozed, notify, list, now, permission, dnd = false }) {
  if (snoozed) return 'snoozed'
  if (!prev) return 'not snoozed'
  if (!notify) return 'no flag'
  if (now < prev - UNSNOOZE_SKEW_MS) return 'ended early'
  if (list != 'main') return 'not in the main list'
  if (dnd) return 'dnd'
  if (permission != 'granted') return `permission ${permission}`
  return 'notify'
}

// a todo's snooze compared with what this tab last saw of it (the baseline at welcome, then every
// observation: _notify_change compares it first, from the hook, each row's render and the minute
// scan, idempotent through the records; the time this tab saw, not the one-shot `unsnoozed`,
// which the list's save clears): a snooze that ended by its time, the dialog's box set, notifies
// `[unsnoozed]` from the device's elected window, kept on screen until clicked (a reminder the
// owner asked for waits on them, as the attention reasons do); returns the step
function _notify_unsnooze(item, { state = _task_state(item), list = null, parent = null, dnd = null } = {}) {
  const seen = _todoer.store.snooze_seen
  if (!seen) return 'baseline' // before the welcome: the baseline records what stands then
  dnd ??= _dnd_on()
  const store = item._global_store?._todoer
  const prev = seen[item.id]
  seen[item.id] = _snooze_record(item)
  list ??= _list_of(item, state)
  const step = _unsnooze_step({
    prev,
    snoozed: store?.snoozed,
    notify: store?.notify,
    list,
    now: Date.now(),
    permission: _notify_permission(),
    dnd,
  })
  if (step != 'notify') return step
  return _notify_todo(item, 'unsnoozed', { state, list, parent })
}

// a project's bound children compared after its own projection changed: their list follows it
// (a standing /land gone puts a child's proposal in the main list; the project design 2.9)
function _notify_children(item) {
  if (!_task_state(item)?.project) return 0
  let compared = 0
  each(_items(), child => {
    if (child.id == item.id || !child.tags.includes('#todo')) return
    const parent = _task_state(child)?.parent
    if (!parent || _item(parent, { silent: true })?.id != item.id) return
    _unsnooze_for_bell(child)
    _notify_change(child)
    compared++
  })
  return compared
}

// every todo compared (the notifier's minute scan): the app announces no store hook for a
// delivery that arrives while this tab owes a save for that store (the foreign `_agent` key is
// overlaid and the task item alone re-rendered), nor for its settlement, so such a hand-back
// is noticed by this scan instead, up to a minute later (longer in a hidden window, whose timers
// the browser throttles)
function _scan_notify() {
  const dnd = _dnd_on()
  let compared = 0
  each(_items(), item => {
    if (!item.tags.includes('#todo')) return
    _notify_change(item, { dnd })
    compared++
  })
  _notify_items(dnd)
  return compared
}

const _notify_tag = id => `todoer:${id}`

const NOTIFY_TEST_DELAY_MS = 5000 // a named item's test notification shows this long after its command: time to go to another window

// a test notification for a named item (`/notify test` with the item's name; the owner,
// 2026-11-25: "i don't have a way to trigger them", "which i can then click and observe"): a
// SAMPLE for the item through the real delivery and its click (_notify_click, through the
// worker's relay or the page): a todo's under its task's reason where that is one that notifies
// (`question` otherwise, with `talk_reason: false` so the talk action carries no reason tag for
// that sample), a chat's last reply under `reply`, any other item's as an agent's write
// of it under `item`. A real event's card can differ: a delegated todo's check-in is one that
// does not stay on screen, and this shows its question, which does. A todo is told as the list
// tells one, by its VISIBLE tags: an item that only depends on the todo tag through a hidden tag
// is none (the review, 2026-11-25: such an item got an empty question; the two clicks below read
// the same). Shown from this window whichever window is elected, under no setting but this
// device's permission, which the command has checked; returns the step as _notify_result
function _notify_test(item) {
  const id = item.saved_id ?? item.id
  const click = () => _notify_click(item.id)
  if (item.tags_visible?.includes('#todo')) {
    const state = _task_state(item)
    const task_reason = NOTIFY_REASONS.includes(state?.reason) && state.reason != 'reply' && state.reason != 'item' ? state.reason : null
    const reason = task_reason ?? 'question'
    const shown = _visible(_extract_todo_snippet(item) ?? '').replace(/\s+/g, ' ')
    return _notify_result(_notify_show({ reason, ...(task_reason ? {} : { talk_reason: false }), shown, label: item.label, parent: state?.parent ? _parent_of(state.parent) : null, id }, click))
  }
  const rep = _vault_replies(item.read())
  if (rep.replies) {
    const shown = item.label || _visible(String(item.text ?? '').split('\n')[0] ?? '')
    return _notify_result(_notify_show({ reason: 'reply', shown, label: null, parent: null, id, body: _reply_line(item.text, undefined, 500), ...(rep.last ? { wait: _wait_key(rep) } : {}) }, click))
  }
  const { shown, body } = _item_preview(item, 500)
  const stamp = _item_stamp(item)
  return _notify_result(_notify_show({ reason: 'item', shown, label: null, parent: null, id, body, ...(stamp ? { wait: _item_wait_key(stamp) } : {}) }, click))
}

// maps the boolean (or Promise<boolean>) returned by `_notify_show` onto `'notify'` or `'refused'`
function _notify_result(shown) {
  return shown && typeof shown.then == 'function' ? shown.then(ok => (ok ? 'notify' : 'refused')) : shown ? 'notify' : 'refused'
}

// resolves to the active service worker registration within `wait` ms, else null
function _notify_registration(wait = NOTIFY_SW_WAIT_MS) {
  const sw = typeof navigator != 'undefined' ? navigator.serviceWorker : null
  const ready = sw?.ready
  if (!ready || typeof ready.then != 'function') return Promise.resolve(null)
  return new Promise(resolve => {
    let settled = false
    const done = reg => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(reg?.active ? reg : null)
    }
    const timer = setTimeout(() => done(null), wait)
    Promise.resolve(ready).then(done, () => done(null))
  })
}

// installs (or replaces after `/_update` without a reload) this evaluation's service-worker click
// listener under its own guard on `window`, independent of `window._todoer_notifier`; returns true
// when the listener is attached on `navigator.serviceWorker`
function _ensure_notify_listener() {
  if (typeof window == 'undefined') return false
  const sw = typeof navigator != 'undefined' ? navigator.serviceWorker : null
  if (!sw || typeof sw.addEventListener != 'function') return false
  const prev = window._todoer_notify_listener
  if (prev === _on_notify_message) return true
  if (typeof prev == 'function') {
    try {
      sw.removeEventListener?.('message', prev)
    } catch (e) {}
  }
  try {
    sw.addEventListener('message', _on_notify_message)
    sw.startMessages?.()
  } catch (e) {
    if (window._todoer_notify_listener === prev) delete window._todoer_notify_listener
    return false
  }
  window._todoer_notify_listener = _on_notify_message
  return true
}

// shapes a notification title line (and an unnamed item waiting row's line): strips the todo tag
// and one state marker, collapses whitespace, and clips to 80 characters
function _notify_line(text) {
  const clean = String(text ?? '')
    .replace(/(^|\s)#todo(?=\s|$)/gi, '$1')
    .replace(/(^|\s)\[[a-z]+\](?=\s|$)/, '$1')
    .replace(/\s+/g, ' ')
    .trim()
  return clean.length > 80 ? clean.slice(0, 79).trimEnd() + '…' : clean
}

// the facts of a task's notification: the title is the reason, then the row's text without the
// tag and the marker (shortened); the body names a labelled item and a child's parent; one
// notification per item (the tag: a newer one replaces the older and alerts again), the
// attention reasons and a snooze's reminder (`unsnoozed`) kept on screen until dismissed; `data`
// carries what the worker-relayed click needs (`source: 'todoer'` and the durable item id, or
// null for `/notify test`)
function _notification_of({ reason, shown, label, parent, id, body = null, item = id }) {
  const title = `[${reason}] ${_notify_line(shown)}`
  body ??= [label, parent ? `child of ${parent}` : null].filter(s => s).join('\n')
  return {
    title,
    options: {
      body,
      tag: _notify_tag(id),
      renotify: true,
      requireInteraction: NOTIFY_ATTENTION.includes(reason) || reason == 'unsnoozed' || reason == 'refused' || reason == 'unlogged',
      icon: '/favicon.ico',
      data: { source: 'todoer', item: item ?? null },
    },
  }
}

// page-owned notification fallback (today's `new Notification` path); `onclick` runs on its click
// (the notification closed first); false when the browser refuses the constructor
function _notify_show_page(title, options, onclick) {
  let notification
  try {
    notification = new Notification(title, options)
  } catch (e) {
    console.warn(`todoer: notification refused: ${e?.message ?? e}`)
    return false
  }
  notification.onclick = () => {
    notification.close()
    onclick()
  }
  return true
}

// whether this document's authenticated account was left (the app sets
// `window._notification_account_left = true` before requesting a reload on an account change or
// explicit sign-out): once set, this document starts no notifications (worker or page), sends no
// `ready`, and answers no clicks even if the owner cancels the reload at the discard prompt
function _notify_account_left() {
  return typeof window != 'undefined' && !!window._notification_account_left
}

// the specific service worker the page's strict `hello`/`relay` handshake confirmed (null before
// confirmation, after this document's account was left, while a replacement worker is being
// probed, on an isolated shared origin, or on an app from before the relay)
function _notify_confirmed_worker() {
  if (typeof window == 'undefined' || _notify_account_left() || window._notification_click_relay !== NOTIFY_CLICK_TYPE) return null
  const worker = window._notification_click_worker
  return worker && typeof worker.postMessage == 'function' ? worker : null
}

// whether this page's app has confirmed a live service worker with click relay
function _notify_relayed() {
  return !!_notify_confirmed_worker()
}

// shows the notification through the active service worker registration so it outlives a page
// reload; declines all notifications (worker and page alike) once this document's account was
// left; ensures this evaluation's click listener stands first, rechecks that the confirmed worker
// is still `reg.active` at show time, and falls back to `_notify_show_page` when
// `navigator.serviceWorker` is absent, no confirmed worker stands, the listener cannot be
// installed, no active registration arrives within `wait` ms, `reg.active` no longer matches the
// confirmed worker, or `showNotification` refuses. Returns a boolean synchronously on the
// synchronous paths, else a Promise<boolean> resolving to whether a notification was actually shown
function _notify_can_quiet(action) {
  const list = typeof window != 'undefined' ? window._notification_click_quiet_actions : null
  if (Array.isArray(list)) return list.includes(action)
  return action == 'talk' && typeof window != 'undefined' && window._notification_click_talk === true
}
function _notify_nonneg(n) {
  return typeof n == 'number' && Number.isSafeInteger(n) && n >= 0 ? n || 0 : null
}
function _notify_bell_count(n) {
  return typeof n == 'number' && Number.isSafeInteger(n) && n > 0 ? n : null
}
// `_snooze_count` normalizes the stored count (e.g. negative -> 0, 1.9 -> 1) before `_notify_nonneg` checks it
function _notify_snooze_id(item, state = _task_state(item)) {
  const count = _notify_nonneg(_snooze_count(item._global_store?._todoer))
  const raw_s = state?.surfaced
  const surfaced = raw_s == null ? 0 : _notify_nonneg(raw_s)
  return count !== null && surfaced !== null ? { count, surfaced } : null
}
function _notify_snooze_spec(spec) {
  if (!spec || typeof spec != 'object' || Array.isArray(spec) || Object.keys(spec).length != 2) return null
  const count = Object.hasOwn(spec, 'count') ? _notify_nonneg(spec.count) : null
  const surfaced = Object.hasOwn(spec, 'surfaced') ? _notify_nonneg(spec.surfaced) : null
  return count !== null && surfaced !== null ? { count, surfaced } : null
}
function _notify_snooze_match(item, spec) {
  const want = _notify_snooze_spec(spec)
  if (!want || window._readonly || !_corpus_current(window) || !item._global_store?._todoer?.notify || !_notify_list_has(item, 'snooze') || _snooze_record(item)) return null
  const cur = _notify_snooze_id(item)
  return cur && cur.count === want.count && cur.surfaced === want.surfaced ? want : null
}
function _notify_wait_mark(kind, raw) {
  return `${kind == 'reply' ? 'r' : 'i'}:${_key_mark(raw)}:${_key_mark([...raw].reverse().join(''))}`
}
function _notify_list_has(item, bin) {
  const list = _todo_list(item)
  return !!list && _LIST_BINS[list].includes(bin)
}
function _notify_is_todo(item) {
  return !!item?.tags_visible?.includes(_NOTIFY_TODO_TAG)
}
// reads the outer `_write_confirm_length` property normally from `window`; requires own positive finite numbers
function _notify_write_caps() {
  const c = typeof window != 'undefined' ? window._write_confirm_length : null
  const ok = k => Object.hasOwn(c, k) && typeof c[k] == 'number' && Number.isFinite(c[k]) && c[k] > 0
  return c && typeof c == 'object' && ok('whole') && ok('block') ? { whole: c.whole, block: c.block } : null
}
function _notify_snooze_busy() {
  return !!_todoer.store._snooze_active
}
function _notify_snooze_blocks(item) {
  const open = _todoer.store._snooze_target
  if (!open || !open.modal || _todoer.store._snooze_active !== open.modal) return false
  if (open.saved_id !== null) return item.saved_id !== open.saved_id
  if (open.id !== null) return item.id !== open.id
  return true
}
function _notify_second(ref, facts) {
  const target = _talk_saved_item(ref)
  if (!target) return null
  const r = facts.reason
  if (_notify_is_todo(target)) {
    const raw_list = facts.list !== undefined ? facts.list : _todo_list(target)
    const list = typeof raw_list == 'string' && Object.hasOwn(_LIST_BINS, raw_list) ? raw_list : null
    if (!list) return null
    if (r == 'unsnoozed') {
      const snooze = _LIST_BINS[list].includes('snooze') && !_snooze_record(target) && target._global_store?._todoer?.notify
        ? (facts.snooze !== undefined ? _notify_snooze_spec(facts.snooze) : _notify_snooze_id(target))
        : null
      return snooze ? { action: 'snooze', title: 'Snooze', snooze } : null
    }
    if (r == 'checkin') {
      const count = list == 'delegated' ? _notify_bell_count(facts.bell ?? _task_state(target)?.surfaced) : null
      return count ? { action: 'bell', title: 'Clear bell', bell: count } : null
    }
    return NOTIFY_REASONS.includes(r) && _LIST_BINS[list].includes('done') ? { action: 'done', title: 'Done' } : null
  }
  if (r == 'reply') {
    const seen = _todoer.store.reply_seen?.[target.id]
    const raw = typeof facts.wait == 'string' && facts.wait ? facts.wait : seen?.replies && seen.last ? _wait_key(seen) : null
    return raw ? { action: 'bell', title: 'Clear bell', bell: _notify_wait_mark('reply', raw) } : null
  }
  if (r == 'item') {
    const entry = _item_stamp(target)
    const raw = typeof facts.wait == 'string' && facts.wait ? facts.wait : entry ? _item_wait_key(entry) : null
    return raw ? { action: 'bell', title: 'Clear bell', bell: _notify_wait_mark('item', raw) } : null
  }
  return null
}
function _notify_quiet_kind(type) {
  if (type == NOTIFY_CLICK_TALK_TYPE) return ['talk', false]
  if (type == NOTIFY_CLICK_TALK_QUERY) return ['talk', true]
  if (type == NOTIFY_CLICK_DONE_TYPE) return ['done', false]
  if (type == NOTIFY_CLICK_DONE_QUERY) return ['done', true]
  if (type == NOTIFY_CLICK_BELL_TYPE) return ['bell', false]
  if (type == NOTIFY_CLICK_BELL_QUERY) return ['bell', true]
  if (type == NOTIFY_CLICK_SNOOZE_TYPE) return ['snooze', false]
  if (type == NOTIFY_CLICK_SNOOZE_QUERY) return ['snooze', true]
  return null
}
function _notify_bell_match(item, spec) {
  if (typeof spec == 'number') {
    if (_todo_list(item) != 'delegated') return null
    const count = _notify_bell_count(spec)
    if (!count) return null
    const state = _task_state(item)
    return _bell(item, state, 'delegated') == 'checkin' && state?.surfaced === count ? { kind: 'todo', count } : null
  }
  if (_notify_is_todo(item)) return null
  if (typeof spec != 'string' || !_NOTIFY_WAIT_RE.test(spec)) return null
  const waits = _waits(item)
  if (waits != (spec[0] == 'r' ? 'reply' : 'item')) return null
  const key = _wait_key_of(item, waits)
  return key && _notify_wait_mark(waits, key) === spec ? { kind: 'wait', key } : null
}
function _notify_done_notice(item, reason, body, shown = '') {
  const text = shown || _visible(item.name ?? '').replace(/\s+/g, ' ')
  void _notify_show(
    { reason, shown: text, label: null, parent: null, id: item.saved_id ?? item.id, body, buttons: false },
    () => _notify_click(item.id)
  )
}
// checks today's log item before the logger runs, with a clock reading of its own
function _notify_log_refusal(log_text, now = new Date()) {
  try {
    const caps = _notify_write_caps()
    if (!caps) return 'write confirmation limits are unavailable'
    const { block } = caps
    const pad = n => String(n).padStart(2, '0')
    const today = `${String.fromCharCode(35)}${now.getFullYear()}/${pad(now.getMonth() + 1)}/${pad(now.getDate())}`
    const entry = `${pad(now.getHours())}:${pad(now.getMinutes())} done ${log_text}`
    const present = typeof _exists == 'function' ? _exists(today) : !!_item(today, { silent: true })
    if (!present) return entry.length >= block ? `daily log entry is too large (${entry.length} chars; limit ${block})` : null
    const log_item = _item(today, { silent: true })
    if (!log_item) return 'daily log label is ambiguous'
    if (_draft(log_item)) return 'daily log item has unsaved changes'
    const size = String(log_item.text ?? '').length + entry.length
    return size >= block ? `daily log item is too large (${size} chars; limit ${block})` : null
  } catch (e) {
    return `could not inspect daily log item (${e?.message ?? e})`
  }
}
function _notify_log_done(item, log_text, shown = '') {
  let fn = null
  try {
    const logger = _item(String.fromCharCode(35) + 'logger', { silent: true })
    if (!logger || typeof logger.eval != 'function') return
    fn = logger.eval("typeof _on_command_log == 'function' ? _on_command_log : null")
  } catch (e) {
    console.error(`todoer: logging completed todo failed: ${e?.message ?? e}`)
    return void _notify_done_notice(item, 'unlogged', `todo was completed, but not logged: ${e?.message ?? e}`, shown)
  }
  if (typeof fn != 'function') return
  const why = _notify_log_refusal(log_text)
  if (why) return void _notify_done_notice(item, 'unlogged', `todo was completed, but not logged: ${why}`, shown)
  try {
    const res = fn('done ' + log_text)
    if (res && typeof res.text == 'string') {
      const created = window._create(res.text, { edit: false })
      if (created && typeof res.init == 'function') res.init(created)
    }
  } catch (e) {
    console.error(`todoer: logging completed todo failed: ${e?.message ?? e}`)
    _notify_done_notice(item, 'unlogged', `todo was completed, but not logged: ${e?.message ?? e}`, shown)
  }
}
function _notify_open_snooze(item, spec) {
  const saved_id = item.saved_id
  Promise.resolve(_snooze_dialog(item))
    .then(answer => {
      if (_notify_account_left()) return
      const cur = _talk_saved_item(saved_id)
      if (!cur || !_notify_snooze_match(cur, spec)) return
      if (answer?.wait) return void _dnd_wait(cur.id)
      if (is_number(answer?.time)) _snooze(cur, answer)
    })
    .catch(() => {})
}
function _notify_show(facts, onclick, wait = NOTIFY_SW_WAIT_MS, { automatic = false } = {}) {
  const blocked = () => _notify_account_left() || (automatic && _dnd_on())
  if (blocked()) return false
  const { title, options } = _notification_of(facts)
  if (typeof navigator == 'undefined' || !navigator.serviceWorker || !_notify_confirmed_worker() || !_ensure_notify_listener())
    return _notify_show_page(title, options, onclick)
  const snap = facts.buttons === false ? null : _notify_second(options.data.item, facts)
  return (async () => {
    const reg = await _notify_registration(wait)
    if (blocked()) return false
    const confirmed = _notify_confirmed_worker()
    if (reg && confirmed && reg.active === confirmed && typeof reg.showNotification == 'function') {
      const target = facts.buttons === false || window._readonly ? null : _talk_saved_item(options.data.item)
      const actions = []
      const extra = {}
      if (target && _notify_can_quiet('talk') && _talk_can_bg_text()) {
        actions.push({ action: _talk_notify.action, title: _talk_notify.title })
        const reason = facts.talk_reason === false ? null : _talk_notify_reason(facts.reason)
        if (reason) extra.reason = reason
      }
      if (target && snap && _notify_can_quiet(snap.action)) {
        actions.push({ action: snap.action, title: snap.title })
        if (snap.bell !== undefined) extra.bell = snap.bell
        if (snap.snooze !== undefined) extra.snooze = snap.snooze
      }
      const swOptions = actions.length ? { ...options, actions, data: { ...options.data, ...extra } } : options
      try {
        await reg.showNotification(title, swOptions)
        return true
      } catch (e) {
        console.warn(`todoer: worker notification refused: ${e?.message ?? e}`)
      }
    }
    if (blocked()) return false
    return _notify_show_page(title, options, onclick)
  })()
}

// LINKED WINDOWS, ONE SELECTION (2026-11-25, 2026-11-26, and 2026-12-08 all-window rule): while
// the link is on, it covers every open window of the account in this browser. A window is linked
// while it holds the switch or hears a live window that does (an unconfirmed provisional Shift ask
// carries `prov: true` and names only its target until `took`). Each linked window's counterpart is
// the other live window reporting a target (used last if several), else the live window used last;
// every window without a target marks its counterpart's item cyan (keeping its own query and place,
// with its buttons and keys acting on that item). Pressing w or the two-panes button in any linked
// window ends the link for all windows (_send_press). One window of an account holds the account-owned sessionStorage
// record once messages have settled (later `since` wins, ties go to greater id; yielding is not
// unlinking). Every message carries `target` (the window's own target saved_id, `true` when
// unsaved, or `null` when the query has no target).
// While the link is on, the distinction is the EXISTENCE of a target (_window_target), never a
// specific query:
// - Where exactly one of the two windows has no target, it stays the list and the other shows the
//   item, whichever window the selection is made in (a selection in the window with a target opens
//   there and tells the no-target window unasked so its mark moves).
// - Where neither has a target, the selecting window stays the list (keeping its query and place)
//   and asks the other window to show the item (`n` set).
// - Where both have targets, the selecting window gives its target up (setting SEND_LIST_QUERY, or
//   the empty query when SEND_LIST_QUERY resolves as a target, with a 15-step _hold_scroll against
//   the app's no-target scroll-up), marks the row, and asks the other window to show the item.
//   For a nonempty release query, giving up a finalized target (a click, select, or finalized
//   entry) adds a history step and Back returns to it, while a target only typed and never
//   finalized is replaced with no step; for the empty release query (when SEND_LIST_QUERY itself
//   names a single item), clearing a shown target makes and finalizes a new history entry even
//   from a typed, unfinalized target.
// - A window with a target shows buttons and takes keys for its own target and ignores unasked
//   selections told by the other window. A window without a target marks the row of the current
//   partner's reported saved target (keeping the optimistic row while a row handoff is pending,
//   waiting up to SEND_SAVE_MS for an unsaved mounted row's first save, moving scroll only when
//   timely and not wholly readable, and clearing its mark when the partner reports none or an
//   unsaved target).
// - A window asked to show an item (`n` set) or a tag search (`query`) opens it (releasing any
//   hold) and answers `took` after opening succeeds; each ask carries `user` (whether the asking
//   window was handling user input, via `window._user_input()`), and when `user === true` the
//   showing window opens through `window._carry_channel_input` so the view is a final history
//   step there; if silent for SEND_ACK_MS, the selecting window forgets the peer, sends `who`,
//   and opens the item locally (with `_carry_input`) if nothing intervened.
// - Other items reach the link through window._todoer_windows: `show(item)` asks the partner to
//   show an item without changing the caller's query or scroll (updating a list caller's mark and
//   buttons on `took`, resolving true on `took` else false, leaving the link intact on timeout),
//   `linked()`, and `toggle()`.
// - Shift+click on an app tag (except one naming a single unsaved item) with another window
//   open links if needed and asks the partner to show it — as an item (`selected`) when the tag
//   names one saved item, or as a search (`query`) when it names none or several or is the log
//   tag (never an item's name) — while keeping this window's query and scroll, falling back to
//   a regular click after SEND_ACK_MS if no answer arrives; Shift+click on a todoer row links
//   if needed, forces this window to become the list regardless of the other window's state,
//   and asks the partner to show the item.
const SEND_KEY = 'mindpage_todoer_send'
const SEND_CHANNEL = 'mindpage_todoer_windows'
const SEND_LIST_QUERY = '#todo' // the one query written when a window with a target becomes the list
const SEND_ACK_MS = 3000 // (a window that is busy with its own update answers late: a large account's selection can hold its page for more than a second)
const SEND_TAKE_MS = 2000 // receiver lookup deadline by the clock (< SEND_ACK_MS so the two waits do not cross)
const SEND_SAVE_MS = 10 * 1000 // unsaved-item wait deadline by the clock
const SEND_HELLO_MS = 30 * 1000 // a window says that it is there this often (a hidden tab's timers run about once a minute)
// A sleep or freeze (clock jump over RESUME_GAP_MS) is not counted as silence toward SEND_STALE_MS.
const SEND_STALE_MS = 2 * 60 * 1000 // a window not heard from for this long is taken to be gone
const SEND_LOG_START_MS = 30 * 1000 // first coarse-pointer channel record line after page start
const SEND_LOG_LIMIT_MS = 10 * 60 * 1000 // at most one coarse-pointer channel record line per window

const _send_account = () => (typeof window != 'undefined' ? (window._user?.uid ?? null) : null)

// whether selection stamp `a` ({ at, id }) beats `b`: later clock wins, ties go to the greater id
const _send_beats = (a, b) => !b || a.at > b.at || (a.at == b.at && a.id > b.id)

// this window's own target carried on channel messages: saved_id, true while unsaved, else null
const _send_target_id = (item = _window_target()) => (item ? item.saved_id || true : null)

// whether the page is currently handling the user's input or a carry of it (the app's
// window._user_input; false on an older app without it, so asks never claim user input unasked)
const _send_user_input = () => typeof window != 'undefined' && typeof window._user_input == 'function' && !!window._user_input()

function _send_on() {
  return _send_since() > 0
}

// when this window turned the link on (0: it did not), owned by the current account:
// a record left in this tab's storage by another account (or without an owner) is forgotten
function _send_since() {
  if (_notify_fixed_view() || _notify_account_left()) return 0
  try {
    const kept = sessionStorage.getItem(SEND_KEY)
    if (!kept) return 0
    const parsed = kept.startsWith('{') ? JSON.parse(kept) : null
    if (!parsed || typeof parsed != 'object' || (parsed.uid ?? null) !== _send_account()) {
      sessionStorage.removeItem(SEND_KEY)
      return 0
    }
    const since = Number(parsed.since)
    return since > 0 ? since : 0
  } catch (e) {
    try {
      sessionStorage.removeItem(SEND_KEY)
    } catch (e2) {}
    return 0
  }
}

// the other window used last among those heard from lately (optionally filtered by `match`); null for none
function _send_peer(now = Date.now(), match = null) {
  if (_notify_fixed_view() || _notify_account_left()) return null
  window._todoer_windows?.awake?.()
  let best = null
  for (const [id, peer] of window._todoer_windows?.peers ?? []) {
    if (now - peer.seen > SEND_STALE_MS || (match && !match(peer))) continue
    if (!best || peer.used > best.used || (peer.used == best.used && peer.seen > best.seen)) best = { id, ...peer }
  }
  return best?.id ?? null
}

// this window's live counterpart (its id) while linked: among other live windows (preferring
// peers confirmed since the last `who` over unheard ones), the one reporting a target (used last
// if several), else the live window used last. A holder whose `to` is null has not yet confirmed
// any peer; during a provisional ask (`prov`), only the named peer links. Null when unlinked/alone
function _send_partner(now = Date.now()) {
  if (_send_on() || _send_peer(now, p => p.on && !p.prov && p.to != null))
    return _send_peer(now, p => !!p.target && !p.unheard) ?? _send_peer(now, p => !p.unheard) ?? _send_peer(now)
  const me = window._todoer_windows?.me
  return me ? _send_peer(now, p => p.on && p.prov && p.to === me) : null
}

const _send_linked = () => _send_on() || !!_send_partner() // link on (including alone while switch is stored)

// current link identity ({ id: holderWindowId, since }, or null when unlinked), used to retire a
// pending save whenever the link ends or is replaced
function _send_link(windows) {
  if (_send_on()) return { id: windows?.me ?? null, since: _send_since() }
  const me = windows?.me
  const now = Date.now()
  const id = _send_peer(now, p => p.on && !p.prov && p.to != null) ?? (me ? _send_peer(now, p => p.on && p.prov && p.to === me) : null)
  return id ? { id, since: windows?.peers.get(id)?.since ?? 0 } : null
}
function _send_same_link(a, b) {
  return !!a && !!b && a.id === b.id && a.since === b.since
}

// cancels the window's one pending handoff (save, ask, or take), or only where `match` holds;
// a provisional ask-opened link (`windows.ask_link`) is confirmed on `took`, kept across a
// replacement Shift ask (`keep_link`), and released otherwise
function _send_cancel(windows, match = null, took = false, keep_link = false) {
  const p = windows?.pending
  if (!p || (match && !match(p))) return
  clearTimeout(p.timer)
  windows.pending = null
  if (took) {
    const confirm = !!windows.ask_link && windows.ask_link === _send_since()
    windows.ask_link = 0
    if (confirm && windows.peers?.size > 1) windows.say?.('hello')
  } else if (!keep_link && windows.ask_link && windows.ask_link === _send_since()) _send_toggle(false)
  p.resolve?.(took)
}

function _set_shown(windows, id) {
  if (!windows || windows.shown === id) return false
  windows.shown = id
  _sync_marks()
  return true
}

// drops all deferred link work (pending handoff, scroll hold, linked mark, and dedup state)
function _send_retire(windows) {
  if (!windows) return
  if (typeof _clear_line_light == 'function') _clear_line_light()
  windows.ask_link = 0
  _send_cancel(windows)
  windows.hold?.()
  windows.last = null
  windows.reported = null
  windows.shown = null
  window._todoer_lc_rows = null
  if (window._todoer_last_change && typeof _prefetch_last_change == 'function') _prefetch_last_change()
  _sync_marks(_window_target())
  if (typeof _talk_target_notify == 'function') _talk_target_notify()
}

// reconciles a no-target window's mark with the current linked partner's reported saved target
// (null when unlinked, no target, or unsaved), leaving an outstanding row handoff's optimistic mark
function _send_sync_shown(windows, partner = _send_partner()) {
  if (!windows || _window_target()) return false
  const pending = windows.pending
  if ((pending?.kind == 'ask' && pending.fallback === true) || (pending?.kind == 'save' && pending.ask)) return false
  const pt = partner ? windows.peers.get(partner)?.target : null
  return _set_shown(windows, typeof pt == 'string' ? pt : null)
}

// the button's press, the w key, and window._todoer_windows.toggle(): links every open window
// when unlinked (and another window is open), or ends the link for all windows from any linked one
function _send_press() {
  if (_notify_fixed_view() || _notify_account_left()) return false
  const windows = window._todoer_windows
  if (!_send_linked()) return _send_peer() ? _send_toggle(true) : false
  const now = Date.now()
  const targets = [...(windows?.peers ?? [])].filter(([, p]) => p.on && now - p.seen <= SEND_STALE_MS).map(([id]) => id)
  if (_send_on()) _send_toggle(false)
  else _send_retire(windows)
  targets.forEach(to => windows?.say('unlink', { to }))
  return false
}

// turns this window's stored switch on or off; redraws buttons and announces the change (syncing
// this window's mark with the partner's target when turning on without a target, or retiring
// deferred work and the linked mark when turning off)
function _send_toggle(on = !_send_on(), provisional = false) {
  if (_notify_fixed_view()) return false
  const windows = window._todoer_windows
  try {
    if (on) sessionStorage.setItem(SEND_KEY, JSON.stringify({ uid: _send_account(), since: Date.now() }))
    else sessionStorage.removeItem(SEND_KEY)
  } catch (e) {}
  if (on && windows) windows.ask_link = provisional ? _send_since() : 0
  if (!on && windows) _send_retire(windows)
  windows?.say(on ? 'who' : 'hello') // (every message says what this window is now: _start_windows)
  if (on && windows) _send_sync_shown(windows)
  _bin_buttons(_selected_item())
  return _send_on()
}

// asks the linked other window to show `item` (or `query`, a tag search when no single item is
// named) without selecting or moving this window; resolves true when the other window answers
// `took` within SEND_ACK_MS, else false (no partner, no saved id for an item, no answer in time,
// or settled early by a cancel from either side: a newer request of this window, a newer selection
// that came in, an unlink, the partner replaced — on timeout no acknowledgement arrived in time,
// and the other window may still have shown or cleared it). A
// plain `show` (no `fallback`) that times out changes nothing else; with `fallback: true` (a row's
// selection in this window), a timeout forgets the peer (dropping an unconfirmed ask-opened link
// `windows.ask_link`), asks `who` so a live partner is back at once, and opens
// `item` locally if nothing else intervened; with a `fallback` function (a tag's
// Shift+click), a timeout forgets the peer, drops any unconfirmed ask-opened link, asks `who`, and
// runs the regular click callback once if nothing intervened
function _send_ask(item, { fallback = false, acted_at = null, selection = null, checked = false, acted = null, open = null, user = null, shift = false, query = null, clear = false } = {}) {
  const windows = window._todoer_windows
  const clear_id = clear && query === '' && typeof item == 'string' && item ? item : null
  const ask_query = typeof query == 'string' && ((query.startsWith('#') && query.length > 1) || clear_id) ? query : null
  const is_query = ask_query !== null
  const target = is_query ? null : typeof item == 'string' ? _item(item, { silent: true }) : item
  if (!windows || (!is_query && !target) || _notify_fixed_view() || _notify_account_left()) return Promise.resolve(false)
  if (!shift && windows.ask_link && windows.ask_link === _send_since()) _send_cancel(windows)
  const to = _send_partner()
  if (!to || (!is_query && !target.saved_id)) return Promise.resolve(false)
  _send_cancel(windows, null, false, !!shift)
  const at = acted_at ?? Math.max(Date.now(), (windows.seen_at ?? 0) + 1)
  const stamp = { at, id: windows.me }
  windows.seen_at = Math.max(windows.seen_at ?? 0, at)
  windows.sel = stamp
  const id = is_query ? null : target.saved_id
  const row_fallback = !is_query && fallback === true
  const tag_fallback = typeof fallback == 'function'
  if (row_fallback) windows.shown = id
  const n = `${_notifier_id()}:${++windows.n}`
  const uid = _send_account()
  const base_acted = acted ?? windows.acted
  const was_on = _send_on()
  const ask_user = typeof user == 'boolean' ? user : _send_user_input()
  const open_raw = tag_fallback ? fallback : live => _open_here(live, selection, checked)
  const opener = row_fallback || tag_fallback ? (open ?? (typeof window._carry_input == 'function' ? window._carry_input(open_raw) : open_raw)) : null
  if (is_query) windows.say('query', { tag: ask_query, ...(clear_id ? { item: clear_id } : {}), target: _send_target_id(), to, n, at, until: Date.now() + SEND_TAKE_MS, user: ask_user })
  else windows.say('selected', { item: id, target: _send_target_id(), to, n, at, until: Date.now() + SEND_TAKE_MS, user: ask_user, ...(!fallback && typeof selection == 'string' && selection ? { selection } : {}) })
  const sentAt = Date.now()
  return new Promise(resolve => {
    const req = {
      kind: 'ask', fallback, n, to, uid, stamp, sentAt, resolve, shift: !!shift, gone: false,
      timer: setTimeout(() => {
        if (windows.pending !== req) return
        windows.pending = null
        resolve(false)
        if (!row_fallback && !tag_fallback) {
          if (_send_sync_shown(windows)) _bin_buttons(_selected_item())
          return
        }
        if (_notify_account_left() || _send_account() !== uid || (was_on && !_send_on())) return
        const cur = _send_partner()
        const drop_link = !!windows.ask_link && windows.ask_link === _send_since()
        const toPeer = windows.peers.get(to)
        const curPeer = cur ? windows.peers.get(cur) : null
        if (!req.gone && cur && cur !== to && toPeer && Date.now() - toPeer.seen <= SEND_STALE_MS && (curPeer?.usedBump ?? 0) > sentAt && (curPeer?.used ?? 0) > (toPeer.used ?? 0)) {
          if (drop_link) _send_toggle(false)
          return
        }
        const ready = row_fallback && windows.shown === id
        windows.peers.delete(to)
        if (drop_link) {
          windows.ask_link = 0
          try {
            sessionStorage.removeItem(SEND_KEY)
          } catch (e) {}
          windows.last = null
        }
        const keep_on = was_on && !drop_link
        const t = Date.now()
        const alt = _send_partner(t) ?? _send_peer(t, p => !!p.target && !p.unheard) ?? _send_peer(t, p => !p.unheard) ?? _send_peer(t)
        if (!_send_on() && !_send_peer(t, p => p.on && !p.prov && p.to != null && !p.unheard))
          for (const [pid, p] of windows.peers) if (p.on && p.unheard) windows.peers.delete(pid)
        windows.say('who')
        const clear = () => { _send_sync_shown(windows); _bin_buttons(_selected_item()) }
        if (tag_fallback) {
          clear()
          if (windows.acted === base_acted && windows.sel === stamp) opener()
          return
        }
        const ok = () => ready && windows.acted === base_acted && windows.sel === stamp && !_window_target()
        if (!ok()) return clear()
        _bin_buttons(_selected_item())
        _update_dom().then(() => {
          if (!ok() || _notify_account_left() || _send_account() !== uid || (keep_on && !_send_on())) return clear()
          const now = _send_partner()
          if (!req.gone && now && now !== to && now !== alt) return
          windows.hold?.()
          windows.shown = null
          const live = _item(target.id, { silent: true })
          if (!live || !opener(live)) { _send_sync_shown(windows); _sync_marks(); _bin_buttons(_selected_item()) }
        })
      }, SEND_ACK_MS),
    }
    windows.pending = req
  })
}

// tells the linked other window this window's own target (item: saved_id, or null for "none" when
// the query has no target), once per target (`forced`: again). With `ask` (a row's selection in
// the list window), asks the partner to show `item` via _send_ask (returning true)
function _send_selected(item, forced = false, acted_at = null, ask = false, selection = null, checked = false) {
  const windows = window._todoer_windows
  if (!windows || _notify_fixed_view() || _notify_account_left()) return false
  const next_last = item ? item.saved_id ?? null : ''
  if (!ask && !forced && next_last !== null && windows.last === next_last && windows.reported === next_last) {
    if (windows.pending?.kind == 'take' && windows.pending.asked) _send_cancel(windows)
    return false
  }
  if (!forced && item && !item.saved_id && windows.pending?.kind == 'save' && windows.pending.item?.id === item.id && windows.pending.ask === ask) return false
  // a newer selection supersedes any pending handoff (save, ask, or take)
  _send_cancel(windows)
  if (ask && (!item || !_bin_row(item))) return false
  const to = _send_partner()
  if (!to) {
    windows.last = null
    windows.reported = null
    if (ask && _send_on()) windows.say('who')
    return false
  }
  if (ask && item.saved_id) return _send_ask(item, { fallback: true, acted_at, selection, checked }), true
  const at = acted_at ?? Math.max(Date.now(), (windows.seen_at ?? 0) + 1)
  const stamp = { at, id: windows.me }
  windows.seen_at = Math.max(windows.seen_at ?? 0, at)
  windows.sel = stamp
  // an unsaved item carries its selection's ordering while waiting for its saved id (within
  // SEND_SAVE_MS by the clock, while it remains selected and the same link stands)
  if (item && !item.saved_id) {
    if (!ask) windows.say('hello', { target: true, at })
    else if (!_window_target() && (windows.last !== '' || windows.reported !== '')) windows.say('hello', { target: null, at })
    _send_when_saved(item, Date.now() + SEND_SAVE_MS, at, ask, selection, checked)
    return false
  }
  windows.say('selected', { item: item ? item.saved_id : null, target: _send_target_id(item), to, at, until: Date.now() + SEND_TAKE_MS })
  return false
}

// tells the linked other window of a selected item that has no saved id yet, once it has one:
// looked at four times a second until `until` (SEND_SAVE_MS by the clock), and given up where
// another item is selected, the link ends or changes, or the account is left
function _send_when_saved(item, until = Date.now() + SEND_SAVE_MS, acted_at = Date.now(), ask = false, selection = null, checked = false) {
  const windows = window._todoer_windows
  const link = _send_link(windows)
  if (!windows || !link || _notify_fixed_view() || _notify_account_left()) return
  _send_cancel(windows)
  const uid = _send_account()
  const acted = windows.acted
  const open_raw = live => _open_here(live, selection, checked)
  const open = ask ? (typeof window._carry_input == 'function' ? window._carry_input(open_raw) : open_raw) : null
  const user = ask ? _send_user_input() : false
  const req = { kind: 'save', item, uid, link, until, acted_at, ask, timer: null }
  windows.pending = req
  if (ask) windows.shown = item.id
  const drop = () => {
    windows.pending = null
    if (ask) { _send_sync_shown(windows); _bin_buttons(_selected_item()) }
  }
  const look = () => {
    if (windows.pending !== req) return
    if (_notify_fixed_view() || _notify_account_left() || _send_account() !== uid || !_send_same_link(link, _send_link(windows)) || Date.now() > until) return drop()
    const own = _window_target()
    const named = ask
      ? (own ? (own.id === item.id ? own : null) : windows.shown === item.id ? _item(item.id, { silent: true }) : null)
      : own
    if (named?.id !== item.id || (ask && !_bin_row(named))) return drop()
    if (named.saved_id) {
      if (ask && !_send_partner()) return drop()
      windows.pending = null
      if (ask) _send_ask(named, { fallback: true, acted_at, selection, checked, acted, open, user })
      else _send_selected(named, true, acted_at, false)
      return
    }
    const left = until - Date.now()
    if (left > 0) req.timer = setTimeout(look, Math.min(250, left))
    else drop()
  }
  const left = until - Date.now()
  if (left > 0) req.timer = setTimeout(look, Math.min(250, left))
  else drop()
}

// applies the other window's selection here without coming forward and without saying it back.
// `asked`: asked to show the item (opens it via _open_here, releasing any hold, and answers
// `took` ONLY after opening succeeds); unasked (only in a window without a target): moves the
// row mark to `message.item` where this window has a mounted row for it, moving scroll only when
// the row is not wholly readable (_row_view_top) and leaving the box untouched. Looked for until
// `until` (send-time SEND_TAKE_MS deadline; late deliveries already past `until` are dropped)
function _send_take(message, asked, until = null) {
  const windows = window._todoer_windows
  if (!windows || typeof message.item != 'string' || _notify_fixed_view() || _notify_account_left()) return false
  const end = until ?? (message.until != null && Number.isFinite(Number(message.until)) ? Number(message.until) : Date.now() + SEND_TAKE_MS)
  if (Date.now() > end) return false
  const uid = _send_account()
  const stamp = { at: Number(message.at) || 0, id: message.id }
  if (!_send_beats(stamp, windows.sel)) return false
  _send_cancel(windows)
  const acted = windows.acted
  // capture the relayed channel input synchronously while the BroadcastChannel message event is in
  // dispatch so an item that arrives on a later attempt within SEND_TAKE_MS still opens as a step
  const sel = asked && typeof message.selection == 'string' && message.selection ? message.selection : null
  const open_raw = item => {
    if (!_open_here(item, null, false)) return false
    if (sel && typeof _light_line == 'function') _light_line(item, sel)
    else if (typeof _clear_line_light == 'function') _clear_line_light()
    return true
  }
  const open = asked && message.user === true && typeof window._carry_channel_input == 'function'
    ? window._carry_channel_input(open_raw)
    : open_raw
  const req = { kind: 'take', id: message.id, item: message.item, asked, uid, until: end, stamp, timer: null }
  windows.pending = req
  if (!asked) windows.shown = message.item
  const still_linked = () => {
    const now = Date.now()
    const peer = windows.peers.get(message.id)
    if (windows.pending !== req || _notify_fixed_view() || _notify_account_left() || _send_account() !== uid || !peer || now - peer.seen > SEND_STALE_MS) return false
    if (!asked) return _send_partner(now) === message.id && peer.target === message.item
    const since = _send_since()
    return (since > 0 && windows.ask_link !== since) || !!_send_peer(now, p => p.on && !p.prov && p.to != null) || _send_partner(now) === message.id
  }
  const attempt = first => {
    if (!still_linked() || Date.now() > end || !_send_beats(stamp, windows.sel) || (!asked && _window_target())) {
      if (windows.pending === req) windows.pending = null
      return false
    }
    const item = _item(message.item, { silent: true })
    // (an unasked selection marks a mounted row alone: a todo made in the other window has its
    // row here a little after its save, so the row is looked for as the item is)
    if (!item || (!asked && !_bin_row(item))) {
      if (!asked && first) { _sync_marks(null); _bin_buttons(_selected_item()) }
      const left = end - Date.now()
      if (left > 0) req.timer = setTimeout(() => attempt(false), Math.min(250, left))
      else if (windows.pending === req) windows.pending = null
      return false
    }
    windows.pending = null
    if (!asked) {
      windows.sel = stamp
      windows.seen_at = Math.max(windows.seen_at ?? 0, stamp.at)
      _sync_marks(item)
      _bin_buttons(_selected_item())
      if (windows.acted === acted) _move_to_row(item)
      return true
    }
    if (_notify_snooze_blocks(item)) return false
    const prev = [windows.last, windows.reported, windows.sel, windows.seen_at, windows.shown]
    windows.hold?.()
    windows.shown = null
    windows.last = item.saved_id ?? item.id
    windows.reported = item.saved_id ?? item.id
    windows.sel = stamp
    windows.seen_at = Math.max(windows.seen_at ?? 0, stamp.at)
    if (!open(item)) { [windows.last, windows.reported, windows.sel, windows.seen_at, windows.shown] = prev; return false }
    windows.say('took', { n: message.n, target: _send_target_id(item) })
    return true
  }
  return attempt(true)
}

// applies a tag query asked by the linked partner (`query` message) without coming forward and
// without saying it back: validates partner, deadline (`until`), and stamp ordering, cancels this
// window's pending handoff, releases any hold, sets no-target bookkeeping (shown, last, reported),
// blurs MindBox, applies MindBox.set(tag, { scroll: true }), reconciles marks and bin buttons,
// and answers `took` with this window's own target ONLY after applying succeeds (each window
// resolves the tag in its own items). An empty tag (`tag: ''`) requires `item` (pressed saved id)
// and runs only while this window still shows that item with no field focused or box edit (checked
// before cancelling work or blurring). If apply throws, restores the five saved bookkeeping fields
// (last, reported, sel, seen_at, shown) without undoing cancel, hold release, blur, or clear
function _send_take_query(message, until = null) {
  const windows = window._todoer_windows
  const clearing = message?.tag === ''
  if (!windows || typeof message?.id != 'string' || typeof message?.tag != 'string' || (clearing ? typeof message.item != 'string' || !message.item : !message.tag.startsWith('#') || message.tag.length < 2) || !message.n || _notify_fixed_view() || _notify_account_left()) return false
  if (message.to != null && message.to !== windows.me) return false
  if (typeof MindBox == 'undefined' || typeof (clearing ? MindBox.clear : MindBox.set) != 'function' || (clearing && typeof MindBox.get != 'function')) return false
  const end = until ?? (message.until != null && Number.isFinite(Number(message.until)) ? Number(message.until) : Date.now() + SEND_TAKE_MS)
  if (Date.now() > end) return false
  const stamp = { at: Number(message.at) || 0, id: message.id }
  const cur = windows.pending?.kind == 'take' && _send_beats(windows.pending.stamp, windows.sel) ? windows.pending.stamp : windows.sel
  if (!_send_beats(stamp, cur)) return false
  const allowed = () => {
    const now = Date.now()
    const peer = windows.peers.get(message.id)
    if (!peer || now - peer.seen > SEND_STALE_MS) return false
    const since = _send_since()
    return (since > 0 && windows.ask_link !== since) || !!_send_peer(now, p => p.on && !p.prov && p.to != null) || _send_partner(now) === message.id
  }
  if (!allowed()) return false
  if (clearing) {
    const box = MindBox.get()
    const active = document.activeElement
    if (window._mindboxDebounced || (typeof window._mindboxApplied == 'string' && box !== window._mindboxApplied) || (active && (active.isContentEditable || ['TEXTAREA', 'INPUT', 'SELECT'].includes(active.tagName))) || _window_target(box)?.saved_id !== message.item) return false
  }
  _send_cancel(windows)
  if (!allowed()) return false
  const prev = [windows.last, windows.reported, windows.sel, windows.seen_at, windows.shown]
  windows.hold?.()
  windows.shown = null
  windows.last = ''
  windows.reported = ''
  windows.sel = stamp
  windows.seen_at = Math.max(windows.seen_at ?? 0, stamp.at)
  const apply = () => {
    if (typeof _clear_line_light == 'function') _clear_line_light()
    MindBox.elem?.blur?.()
    if (clearing) {
      MindBox.clear()
      const top = (typeof window != 'undefined' ? window._page_top?.() : null) ?? document.querySelector('.header')?.offsetTop ?? 0
      const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
      if (typeof _announce_jump == 'function') _announce_jump()
      typeof _scroll_to == 'function' ? _scroll_to(top) : scroller.scrollTo(0, top)
    } else MindBox.set(message.tag, { scroll: true })
  }
  const run = message.user === true && typeof window._carry_channel_input == 'function'
    ? window._carry_channel_input(apply)
    : apply
  try {
    run()
  } catch (e) {
    [windows.last, windows.reported, windows.sel, windows.seen_at, windows.shown] = prev
    return false
  }
  if (!_send_sync_shown(windows)) _sync_marks()
  _bin_buttons(_selected_item())
  windows.say('took', { n: message.n, target: _send_target_id() })
  return true
}

// whether mouse event `e` is a primary-button press with Shift alone (no Ctrl, Meta, or Alt)
function _is_shift_click(e) {
  return !!e?.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey && (e.button == null || e.button === 0)
}

// whether another window of this account is open and reachable for an ask
function _send_can_open_other() {
  return typeof window != 'undefined' && !!window._todoer_windows && !window._todoer_windows.hidden && !_notify_fixed_view() && !_notify_account_left() && !!(_send_partner() || (!_send_linked() && _send_peer()))
}

// computes the pressed tag and the mark's text up to the caret by the app's own rule
// (mind.page src/routes/index.svelte onTagClick lines 4331-4372, src/util.js renderTag line 279):
// unescapes tag and reltag, matches the common suffix of tag and rendered reltag, reads the
// caret offset via document.caretRangeFromPoint at pageX/pageY less documentElement scroll, and
// maps that offset into tag (ignoring any leading underscore on a hidden tag). With an empty
// reltag (a frame's quiet tag link), suffix is empty and the full tag is kept
function _tag_click_pressed(tag, reltag, e) {
  const unesc = s => (typeof _ != 'undefined' && typeof _.unescape == 'function' ? _.unescape(s) : String(s ?? ''))
  tag = unesc(tag)
  reltag = unesc(reltag)
  const rendered = reltag.replace(/^#_?\/*(?=[^/])/, '')
  let suffix = rendered
  while (!tag.endsWith(suffix)) suffix = suffix.substring(1)
  const tagNode = e?.target?.closest?.('mark') ?? e?.target ?? null
  let text = tagNode?.textContent ?? ''
  if (suffix && typeof document != 'undefined' && typeof document.caretRangeFromPoint == 'function') {
    const sx = document.documentElement?.scrollLeft ?? 0
    const sy = document.documentElement?.scrollTop ?? 0
    const x = (typeof e?.pageX == 'number' ? e.pageX : (e?.clientX ?? NaN) + sx) - sx
    const y = (typeof e?.pageY == 'number' ? e.pageY : (e?.clientY ?? NaN) + sy) - sy
    let range = null
    if (Number.isFinite(x) && Number.isFinite(y)) {
      try {
        range = document.caretRangeFromPoint(x, y)
      } catch (err) {
        range = null
      }
    }
    if (range) {
      let pos = text.length
      if (tagNode && tagNode.contains?.(range.startContainer)) {
        const before = document.createRange()
        before.setStart(tagNode, 0)
        before.setEnd(range.startContainer, range.startOffset)
        text = before.toString()
        pos = text.length
      }
      pos = Math.max(pos, rendered.length - suffix.length)
      pos = tag.length - suffix.length + (pos - (rendered.length - suffix.length))
      tag = tag.substring(0, pos) + (tag.substring(pos).match(/^[^/]*/) ?? [''])[0]
    }
  }
  return { tag: tag.replace(/^#_/, '#'), text }
}

// links with a live peer if unlinked and asks the other window to show `item` (as `selected`) or
// `query` (as `query`), keeping this window's query and scroll. Returns true when the ask was sent
// (running `fallback` once on timeout if nothing intervened), else false so the caller runs its
// regular action untouched
function _send_open_other(item, fallback, query = null) {
  const windows = typeof window != 'undefined' ? window._todoer_windows : null
  if (!windows || windows.hidden || _notify_fixed_view() || _notify_account_left()) return false
  if (item ? !item.saved_id : !query) return false
  let to = _send_partner()
  if (!to) {
    if (_send_linked() || !_send_peer()) return false
    _send_toggle(true, true)
    to = _send_partner()
    if (!to) return false
    windows.ask_link = _send_since()
  }
  _send_ask(item, { fallback, shift: true, ...(item ? {} : { query }) })
  return true
}

// opens `tag` in the other window, linking first if unlinked and a live peer stands: as an item
// (`selected`) when `tag` names one saved item, or as a search (`query`) when it names none or
// several or is the log tag (which the app reserves for log entries and never takes as an item's
// name, so it is not looked up); a tag naming one unsaved item stays a regular click. Returns
// true when the ask was sent (running `fallback` once on timeout if nothing intervened), else
// false so the caller leaves/runs the regular click untouched
function _send_open_tag(tag, fallback) {
  if (typeof tag != 'string' || !tag.startsWith('#') || tag.length < 2) return false
  const item = tag.toLowerCase() == '#log' ? null : _item(tag, { silent: true })
  return _send_open_other(item, fallback, item ? null : tag)
}

// composes with the app's window._handleTagClick(id, tag, reltag, e): on a Shift-alone primary
// press (except on a tag naming a single unsaved item) with another window reachable,
// cancels the event as the app's handler would and asks the other window to show the item or
// search, keeping a fallback that invokes `orig` with the original tag/reltag and a detached
// target holding the pressed text up to the caret; every other press calls `orig` directly with
// the same `this` and args
function _handle_tag_click(orig, self, id, tag, reltag, e) {
  if (!_is_shift_click(e) || !_send_can_open_other())
    return orig.call(self, id, tag, reltag, e)
  const pressed = _tag_click_pressed(tag, reltag, e)
  const sx = typeof document != 'undefined' ? (document.documentElement?.scrollLeft ?? 0) : 0
  const sy = typeof document != 'undefined' ? (document.documentElement?.scrollTop ?? 0) : 0
  const pageX = typeof e?.pageX == 'number' ? e.pageX : (e?.clientX ?? 0) + sx
  const pageY = typeof e?.pageY == 'number' ? e.pageY : (e?.clientY ?? 0) + sy
  const cx = pageX - sx
  const cy = pageY - sy
  const altKey = !!e?.altKey
  const fallback = () => {
    const fake = typeof document?.createElement == 'function' ? document.createElement('span') : { closest: () => null, contains: () => false, textContent: '' }
    fake.textContent = pressed.text
    const csx = typeof document != 'undefined' ? (document.documentElement?.scrollLeft ?? 0) : 0
    const csy = typeof document != 'undefined' ? (document.documentElement?.scrollTop ?? 0) : 0
    const ev = { target: fake, pageX: csx + cx, pageY: csy + cy, altKey, shiftKey: false, ctrlKey: false, metaKey: false, button: 0, stopPropagation() {}, preventDefault() {} }
    orig.call(self, id, tag, reltag, ev)
  }
  if (!_send_open_tag(pressed.tag, fallback)) return orig.call(self, id, tag, reltag, e)
  e?.stopPropagation?.()
  e?.preventDefault?.()
}

// composes with the app's window._handleNumberClick(id, e): on a Shift-alone primary press with
// another window reachable, for an item that has a saved_id, asks the other window to show the
// item (linking first if unlinked) and keeps this window's query and scroll; on silence, falls
// back to calling `orig` once with a Shift-alone event (never a plain click, which would move
// an already-selected item). Every other press calls `orig` untouched with the same `this` and
// args and returns its value
function _handle_number_click(orig, self, id, e) {
  if (!_is_shift_click(e) || !_send_can_open_other()) return orig.call(self, id, e)
  const item = typeof id == 'string' && id ? _item('id:' + id, { silent: true }) : null
  if (!item) return orig.call(self, id, e)
  const fallback = () => {
    const ev = { shiftKey: true, altKey: false, metaKey: false, ctrlKey: false, button: 0, stopPropagation() {}, preventDefault() {} }
    orig.call(self, id, ev)
  }
  if (!_send_open_other(item, fallback)) return orig.call(self, id, e)
}

// wraps an app click entry (`window[prop]`) once, keeping the app's handler on
// `windows[slot + '_orig']` and refreshing `windows['on_' + slot]` on code updates without
// wrapping a second time. If the app has not yet mounted its first Item when _start_windows runs
// (or on an older app without the entry), waits via a one-shot property setter so Item.svelte's
// `if (!window[prop])` still installs the app's handler first
function _wrap_click(windows, prop, slot, handler) {
  if (typeof window == 'undefined' || !windows || _notify_fixed_view()) return false
  const origKey = slot + '_orig'
  const wrapKey = slot + '_wrap'
  const latchKey = slot + '_latch'
  const onKey = 'on_' + slot
  const retryKey = 'wrap_' + slot
  windows[onKey] = function (...args) {
    return handler(windows[origKey], this, ...args)
  }
  if (windows[wrapKey]) return true
  if (typeof window[prop] != 'function') {
    if (!windows[latchKey]) {
      windows[latchKey] = true
      try {
        Object.defineProperty(window, prop, {
          configurable: true,
          get: () => undefined,
          set: fn => {
            delete window[prop]
            window[prop] = fn
            windows[latchKey] = false
            if (typeof fn == 'function') windows[retryKey]?.()
          },
        })
      } catch (e) {
        windows[latchKey] = false
      }
    }
    return false
  }
  windows[origKey] = window[prop]
  windows[wrapKey] = function (...args) {
    return windows[onKey].apply(this, args)
  }
  window[prop] = windows[wrapKey]
  return true
}

const _LINE_HL = 'todoer-line', _LINE_DIM_ATTR = 'data-todoer-line-dim', _LINE_DIM_MARK_ATTR = 'data-todoer-line-dim-mark', _LINE_LIT_ATTR = 'data-todoer-line-lit', _LINE_BLK = 'ul, ol, div, p, pre, blockquote, table, hr, h1, h2, h3, h4, h5, h6, section, details, summary'
// WebKit builds before its fix of bug 290307 skip ::highlight() on text inside an anonymous block (text beside a block child such as a nested list); dim those containers by color except the lit line's own host (the .content prefix outranks the app's rule for a bullet's wrapper and yields to a widget's own colors)
const _LINE_HL_CSS = `::highlight(${_LINE_HL}) { color: rgba(221, 221, 221, 0.5); text-decoration-color: rgba(221, 221, 221, 0.5); } a::highlight(${_LINE_HL}), a ::highlight(${_LINE_HL}) { color: rgba(119, 153, 238, 0.5); text-decoration-color: rgba(119, 153, 238, 0.5); } :is(code.tag-link, code.command-link)::highlight(${_LINE_HL}), :is(code.tag-link, code.command-link) ::highlight(${_LINE_HL}) { color: rgba(153, 187, 255, 0.5); text-decoration-color: rgba(153, 187, 255, 0.5); } [${_LINE_DIM_ATTR}] :is(mark, span.highlight)::highlight(${_LINE_HL}), [${_LINE_DIM_ATTR}] :is(mark, span.highlight) ::highlight(${_LINE_HL}) { color: currentColor; text-decoration-color: currentColor; } [${_LINE_DIM_ATTR}] :is(mark, span.highlight)[${_LINE_DIM_MARK_ATTR}] { opacity: 0.5; } .content[${_LINE_DIM_ATTR}] :is(span.list-item, div, blockquote, section, details, td, th, li):not([${_LINE_LIT_ATTR}]):has(> :is(${_LINE_BLK})) { color: rgba(221, 221, 221, 0.5); } :where([${_LINE_DIM_ATTR}] [${_LINE_LIT_ATTR}]) { color: rgb(221, 221, 221); } [${_LINE_DIM_ATTR}] li::marker { color: rgba(221, 221, 221, 0.5); } [${_LINE_DIM_ATTR}] { text-emphasis-color: transparent; box-shadow: 0 0 0 0 transparent; }`

function _line_range(root, want, norm, wantRes) {
  if (!root || !want) return null
  let cur = [], plain = '', titled = '', seen = null, hit = null, nHit = 0, first = null, last = null
  const flush = () => {
    if (cur.length && (norm(plain) == want || norm(titled) == want || (wantRes && norm(titled) == wantRes)) && ++nHit == 1) hit = cur
    cur = []; plain = ''; titled = ''; seen = null
  }
  const walk = (el, mark) => {
    for (const n of el.childNodes ?? []) {
      if (n.nodeType === 3 && n.nodeValue) {
        if (/\S/.test(n.nodeValue)) { if (!first) first = n; last = n }
        cur.push({ n, t: n.nodeValue }); plain += n.nodeValue
        if (mark) { if (seen !== mark) { titled += mark.getAttribute('title'); seen = mark } } else { titled += n.nodeValue; seen = null }
      } else if (n.nodeType === 1 && !n.hidden && !/^(?:SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG)$/.test(n.tagName) && !n.classList?.contains('child-tag') && !(typeof getComputedStyle == 'function' && getComputedStyle(n).display == 'none')) {
        if (n.tagName == 'BR') flush()
        else if (/^(?:P|LI|UL|OL|DIV|H[1-6]|BLOCKQUOTE|TR|TD|TH|PRE|HR|TABLE|SECTION|DETAILS|SUMMARY)$/.test(n.tagName)) { flush(); walk(n, null); flush() }
        else walk(n, n.tagName == 'MARK' && !n.classList?.contains('link') && n.getAttribute?.('title') ? n : mark)
      }
    }
  }
  walk(root, null); flush()
  if (nHit != 1) return null
  const a = hit.find(p => /\S/.test(p.t)), b = hit.findLast(p => /\S/.test(p.t))
  if (!a || !b) return null
  const aOff = a.t.search(/\S/), bOff = b.t.trimEnd().length
  const r = document.createRange(); r.setStart(a.n, aOff); r.setEnd(b.n, bOff)
  const rest = []
  if (first !== a.n) { const x = document.createRange(); x.setStart(root, 0); x.setEndBefore(a.n); rest.push(x) }
  if (last !== b.n) { const x = document.createRange(); x.setStartAfter(b.n); x.setEnd(root, root.childNodes.length); rest.push(x) }
  let lit = a.n.parentElement
  while (lit && lit !== root && !lit.classList?.contains('list-item') && !/^(?:P|LI|UL|OL|DIV|H[1-6]|BLOCKQUOTE|TR|TD|TH|PRE|HR|TABLE|SECTION|DETAILS|SUMMARY)$/.test(lit.tagName)) lit = lit.parentElement
  return { range: r, rest, lit: lit && lit !== root ? lit : null }
}

function _dim_line_marks(root, keep) {
  try {
    // app search marks carry class `highlight` and no other handle
    for (const m of root?.querySelectorAll?.(':is(mark, span.highlight):not(:scope mark *)') ?? []) {
      if (keep?.length && !keep.some(r => typeof r.intersectsNode != 'function' || r.intersectsNode(m))) m.setAttribute(_LINE_DIM_MARK_ATTR, '')
      else m.removeAttribute(_LINE_DIM_MARK_ATTR)
    }
  } catch (e) {}
}

function _clear_line_light() {
  const w = typeof window != 'undefined' ? window._todoer_windows : null
  const el = w?.light?.el, lit = w?.light?.lit
  if (w) w.light = null
  try { if (typeof CSS != 'undefined' && CSS?.highlights) CSS.highlights.delete(_LINE_HL) } catch (e) {}
  _dim_line_marks(el, null)
  try { lit?.removeAttribute?.(_LINE_LIT_ATTR) } catch (e) {}
  try { el?.removeAttribute?.(_LINE_DIM_ATTR); el?.removeAttribute?.('_clickable'); if (el) delete el._clickable } catch (e) {}
}

function _light_line(item, raw) {
  const w = typeof window != 'undefined' ? window._todoer_windows : null
  if (!w || !item || typeof raw != 'string' || !raw) return _clear_line_light()
  const line = raw.replace(/\r$/, ''), lines = String(item.text ?? '').split(/\r?\n/)
  const idx = lines.indexOf(line)
  if (idx < 0) return _clear_line_light()
  const norm = s => String(s ?? '').replace(/[*_~`]/g, '').replace(/\s+/g, ' ').trim()
  const key = s => norm(String(s ?? '').trim().replace(/^(?:>\s*)+/, '').replace(/^(?:#{1,6}\s+|(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/, '').replace(/\[([^\]\[]+)\]\((?:[^()\s]+(?:\([^()\s]*\)[^()\s]*)*)(?:\s+"[^"]*")?\)/g, '$1').replace(/\[([^\]\[]+)\]\[[^\]]*\]/g, '$1'))
  const want = key(line)
  if (!want || lines.filter(l => key(l) == want).length != 1) return _clear_line_light()
  const label = item.label
  const resText = label && typeof _replace_tags == 'function' && typeof _resolve_tag == 'function'
    ? _replace_tags(lines.join('\n'), '(^|\\s|\\()(#/[^#\\s<>&?!,.;:"\'`(){}\\[\\]]+)', (m, pfx, tag, off, orig) => (orig.slice(0, off + pfx.length).trimEnd().endsWith('](') ? m : pfx + (_resolve_tag(label, tag) ?? tag)))
    : null
  const rlines = resText ? resText.split('\n') : lines
  const wantRes = key(rlines[idx])
  if (rlines.filter(l => key(l) == wantRes).length != 1) return _clear_line_light()
  const prevEl = item.id != null && w.light?.id === item.id ? w.light.el : (_clear_line_light(), null)
  const prevLit = prevEl ? w.light?.lit ?? null : null
  const light = (w.light = { id: item.id, el: prevEl, lit: prevLit })
  _update_dom().then(() => {
    if (w.light !== light) return
    const t = document.querySelector('.column:not(.hidden) .container.target') ?? document.querySelector('.container.target')
    const root = t?.getAttribute('data-item-id') == item.id ? t.querySelector('.item > .content') : null
    const hit = root && typeof CSS != 'undefined' && CSS?.highlights && typeof Highlight == 'function' ? _line_range(root, want, norm, wantRes != want ? wantRes : null) : null
    if (!hit) return _clear_line_light()
    const { range, rest, lit } = hit
    if (rest.length) {
      if (prevEl && prevEl !== root) { _dim_line_marks(prevEl, null); try { prevEl.removeAttribute?.(_LINE_DIM_ATTR); prevEl.removeAttribute?.('_clickable'); delete prevEl._clickable } catch (e) {} }
      if (prevLit && prevLit !== lit) try { prevLit.removeAttribute?.(_LINE_LIT_ATTR) } catch (e) {}
      let st = document.getElementById('todoer-line-light-style')
      if (!st) { st = document.createElement('style'); st.id = 'todoer-line-light-style'; document.head.appendChild(st) }
      if (st.textContent != _LINE_HL_CSS) st.textContent = _LINE_HL_CSS
      CSS.highlights.set(_LINE_HL, new Highlight(...rest))
      root.removeAttribute?.(_LINE_DIM_ATTR); _dim_line_marks(root, [range]); try { lit?.setAttribute?.(_LINE_LIT_ATTR, '') } catch (e) {}; void root.offsetWidth; root.setAttribute?.(_LINE_DIM_ATTR, '')
      light.el = root; light.lit = lit
      // a tap on the lit item's content takes the light away in place of opening the editor: the app asks an element's _clickable before it edits (the owner, 2026-12-19)
      try { root.setAttribute?.('_clickable', ''); root._clickable = () => (_clear_line_light(), true) } catch (e) {}
    } else _clear_line_light()
    const r = range.getBoundingClientRect?.(), vh = typeof visualViewport != 'undefined' ? visualViewport?.height : innerHeight
    if (r?.height > 0 && vh > 0 && (r.top < 80 || r.bottom > vh - 60)) {
      const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
      const to = Math.max(0, scroller.scrollTop + r.top - vh / 3)
      if (typeof _announce_jump == 'function') _announce_jump()
      typeof _scroll_to == 'function' ? _scroll_to(to) : scroller?.scrollTo?.(0, to)
    }
  })
}

// the windows' channel, once per page (skipped on fixed shared views): each window says it is
// there (start, when asked, every SEND_HELLO_MS, and at a use, at most once a second) with its
// last use time, and `bye` at pagehide. Another account's message or a left account is ignored
function _start_windows() {
  if (typeof BroadcastChannel != 'function' || _notify_fixed_view()) return
  const api = { show: (item, selection = null) => _send_ask(item, typeof selection == 'string' && selection ? { selection } : {}), linked: _send_linked, toggle: _send_press }
  const install_wrappers = w => {
    w.wrap_tag = () => typeof _wrap_click == 'function' && _wrap_click(w, '_handleTagClick', 'tag', _handle_tag_click)
    w.wrap_num = () => typeof _wrap_click == 'function' && _wrap_click(w, '_handleNumberClick', 'num', _handle_number_click)
    w.wrap_tag()
    w.wrap_num()
  }
  if (window._todoer_windows) {
    Object.assign(window._todoer_windows, api)
    install_wrappers(window._todoer_windows)
    return
  }
  const me = _notifier_id()
  const windows = (window._todoer_windows = { me, channel: new BroadcastChannel(SEND_CHANNEL), peers: new Map(), pending: null, hold: null, n: 0, last: null, reported: null, shown: null, sel: null, seen_at: 0, acted: 0, used: document.hasFocus() ? Date.now() : 0, said: 0, ask_link: 0, hidden: false, tag_orig: null, tag_wrap: null, tag_latch: false, on_tag: null, wrap_tag: null, num_orig: null, num_wrap: null, num_latch: false, on_num: null, wrap_num: null, ...api })
  install_wrappers(windows)
  let replies = 0
  windows.say = (type, more = {}) => {
    if (windows.hidden || _notify_account_left() || _notify_fixed_view()) return
    try {
      const since = _send_since()
      const ordered = type == 'selected' || type == 'query' || type == 'took' || (type == 'hello' && 'at' in more)
      const target = 'target' in more ? more.target : _send_target_id()
      const lcAt = Number(window._todoer_last_change_at) || 0
      const hasLists = typeof _mounted_lists == 'function' && _mounted_lists().length > 0
      let lcRows = null
      if (type != 'bye' && type != 'unlink' && window._todoer_last_change && hasLists && typeof _row_sequence == 'function') {
        try {
          lcRows = (_row_sequence()?.seq ?? []).slice(0, 60).map(r => r.item?.saved_id).filter(Boolean)
        } catch (e) {}
      }
      const lc =
        type != 'bye' && type != 'unlink' && lcAt > 0
          ? { lc: !!window._todoer_last_change, lc_at: lcAt, ...(lcRows !== null ? { lc_rows: lcRows } : {}) }
          : {}
      const prov = since > 0 && windows.ask_link === since
      const holderTo = prov && windows.pending?.kind == 'ask' ? windows.pending.to : since > 0 ? _send_partner() : null
      windows.channel.postMessage({ type, id: me, uid: _send_account(), used: windows.used, on: since > 0, ...(prov ? { prov: true } : {}), ...(type == 'who' && !prov ? { probe: `${me}:${replies}` } : {}), since, to: holderTo, ...lc, ...more, target })
      if (type != 'bye' && type != 'unlink') {
        replies++
        const told = target == null ? '' : target
        windows.reported = told
        if (ordered && _send_partner()) windows.last = told
      }
    } catch (e) {}
  }
  const look = () => `${!!_send_peer()}|${_send_linked()}`
  windows.channel.onmessage = event => {
    const message = event?.data
    if (windows.hidden || !message || typeof message != 'object' || typeof message.id != 'string' || message.id == me) return
    if ((message.uid ?? null) !== _send_account() || _notify_account_left() || _notify_fixed_view()) return
    const before = look()
    const wasLinked = _send_linked()
    const prevPartner = _send_partner()
    const prevShown = windows.shown
    const saidBefore = replies
    const nowAt = Date.now()
    const is_live = (id, now = Date.now()) => {
      const p = windows.peers.get(id)
      return !!p && now - p.seen <= SEND_STALE_MS
    }
    const accepts = (id, now = Date.now()) => {
      if (!is_live(id, now)) return false
      const s = _send_since()
      if ((s > 0 && windows.ask_link !== s) || _send_peer(now, p => p.on && !p.prov && p.to != null)) return true
      if (s > 0 && windows.ask_link === s && windows.pending?.kind == 'ask') return windows.pending.to === id
      return _send_partner(now) === id
    }
    if (message.type == 'who' && !message.prov) {
      const key = typeof message.probe == 'string' && message.probe ? message.probe : message.id
      for (const [pid, p] of windows.peers) {
        if (pid != message.id && !p.replied?.delete(key)) p.unheard = true
      }
    }
    const prevPeer = windows.peers.get(message.id)
    const prevTargetAt = prevPeer?.targetAt ?? null
    const msgAt = message.at != null && Number.isFinite(Number(message.at)) ? Number(message.at) : null
    const nextTarget = msgAt !== null && prevTargetAt !== null && msgAt < prevTargetAt ? (prevPeer?.target ?? null) : (message.target ?? null)
    const matchedTook = message.type == 'took' && windows.pending?.kind == 'ask' && windows.pending.n == message.n && windows.pending.to == message.id
    const nextTargetAt = matchedTook
      ? Math.max(prevTargetAt ?? -Infinity, windows.pending.stamp.at)
      : msgAt !== null && (prevTargetAt === null || msgAt > prevTargetAt)
        ? msgAt
        : prevTargetAt
    const nextUsed = Number(message.used) || 0
    const activeUse = !message.reply && nextUsed > (prevPeer?.used ?? 0)
    const usedBump = activeUse ? nextUsed : (prevPeer?.usedBump ?? 0)
    const replied = prevPeer?.replied ?? new Set()
    if (message.type == 'hello' && typeof message.reply == 'string' && message.reply && (!prevPeer?.unheard || !windows.peers.has(message.reply))) {
      replied.add(message.reply)
      if (replied.size > 32) replied.delete(replied.values().next().value)
    }
    if (message.type == 'bye') windows.peers.delete(message.id)
    else windows.peers.set(message.id, { used: nextUsed, usedBump, seen: nowAt, on: !!message.on, prov: !!message.prov, to: message.to ?? null, since: Number(message.since) || 0, target: nextTarget, targetAt: nextTargetAt, unheard: false, replied })
    // ONE stored record per account once the messages have settled: of two windows holding it,
    // the later `since` stays (ties: greater id). Giving it up is not unlinking: an ask this
    // window sent can still take its `took`. What does not survive giving it up: a selection
    // that waits for its saved id (the link's identity changed: retired below), and the fallback
    // of a row's ask that then times out (it was sent as the holder: no local open, no `who`)
    const mine = _send_since()
    const leaving = message.type == 'bye' && windows.pending?.kind == 'ask' && windows.pending.fallback && windows.pending.to == message.id
    if (leaving && windows.pending.shift) windows.pending.gone = true
    let yielded = false
    let lcChanged = false
    if (message.type == 'unlink' && message.to == me && mine > 0) _send_toggle(false)
    else if (message.on && mine > 0 && message.type != 'bye' && message.type != 'unlink') {
      const theirs = Number(message.since) || 0
      if (theirs > mine || (theirs == mine && message.id > me)) {
        windows.ask_link = 0
        try {
          sessionStorage.removeItem(SEND_KEY)
        } catch (e) {}
        yielded = true
      }
      if (message.type != 'who') windows.say('hello')
    }
    // retire deferred work if the link ended/changed or the counterpart was replaced (keeping a
    // pending ask when its sole counterpart left via bye, or a Shift ask when its recipient left
    // via bye even with another window open, so its local action still runs)
    let partner = _send_partner()
    if (wasLinked && !_send_linked()) {
      if (!leaving) _send_retire(windows)
    } else {
      _send_cancel(windows, p => {
        if (p.kind == 'save') return !_send_same_link(p.link, _send_link(windows)) || (p.ask && !partner)
        if (p.kind == 'take') return p.asked ? !accepts(p.id) : partner !== p.id || (message.id == partner && nextTarget !== p.item)
        if (p.kind == 'ask') {
          if (p.gone || !partner || partner === p.to) return false
          if (!is_live(p.to)) return true
          return message.id === partner && activeUse && nextUsed > (windows.peers.get(p.to)?.used ?? 0) && nextUsed > p.sentAt
        }
        return false
      })
      partner = _send_partner()
      if (!partner && !((windows.pending?.kind == 'ask' && windows.pending.fallback === true) || (windows.pending?.kind == 'save' && windows.pending.ask))) _set_shown(windows, null)
    }
    if (prevPartner && partner !== prevPartner) {
      window._todoer_lc_rows = null
      if (window._todoer_last_change && typeof _prefetch_last_change == 'function') _prefetch_last_change()
    }
    if (message.type != 'bye' && message.type != 'unlink') {
      const linkedFrom = accepts(message.id)
      if (linkedFrom && message.at != null && Number.isFinite(Number(message.at))) windows.seen_at = Math.max(windows.seen_at ?? 0, Number(message.at))
      if (linkedFrom && Number(message.lc_at) > 0) {
        const theirAt = Number(message.lc_at)
        const myAt = Number(window._todoer_last_change_at) || 0
        if (!myAt || theirAt > myAt || (theirAt == myAt && message.id < me)) {
          const next = !!message.lc
          if (!next || (typeof _last_change_can == 'function' ? _last_change_can() : typeof window._show_last_change == 'function')) {
            const prev = !!window._todoer_last_change
            window._todoer_last_change = next
            window._todoer_last_change_at = theirAt
            if (!next) {
              window._todoer_lc_rows = null
              if (typeof window._show_last_change == 'function') window._show_last_change(null)
            }
            if (prev !== next) lcChanged = true
          }
        }
      }
      if (linkedFrom && window._todoer_last_change && Array.isArray(message.lc_rows)) {
        window._todoer_lc_rows = message.lc_rows
        if (typeof _prefetch_last_change == 'function') _prefetch_last_change()
      }
      if (message.type == 'who') windows.say('hello', { reply: message.prov ? true : typeof message.probe == 'string' && message.probe ? message.probe : message.id })
      else if (message.type == 'selected' && linkedFrom && (message.n ? message.to == me : message.id == partner)) {
        const end = message.until != null && Number.isFinite(Number(message.until)) ? Number(message.until) : Date.now() + SEND_TAKE_MS
        const stamp = { at: Number(message.at) || 0, id: message.id }
        const asked = !!message.n
        windows.seen_at = Math.max(windows.seen_at ?? 0, stamp.at)
        if (asked || !_window_target()) {
          const cur = windows.pending?.kind == 'take' && _send_beats(windows.pending.stamp, windows.sel) ? windows.pending.stamp : windows.sel
          if (_send_beats(stamp, cur)) {
            if (Date.now() > end) {
              if (!asked) windows.sel = stamp
            } else {
              _send_cancel(windows)
              partner = _send_partner()
              if (asked ? accepts(message.id) : partner === message.id) {
                if (!asked && !message.item) { windows.sel = stamp; _set_shown(windows, null) }
                else _send_take(message, asked, end)
              }
            }
          }
        }
      }
      else if (message.type == 'query' && message.to == me && linkedFrom) {
        const end = message.until != null && Number.isFinite(Number(message.until)) ? Number(message.until) : Date.now() + SEND_TAKE_MS
        const stamp = { at: Number(message.at) || 0, id: message.id }
        windows.seen_at = Math.max(windows.seen_at ?? 0, stamp.at)
        _send_take_query(message, end)
        partner = _send_partner()
      }
      else if (message.type == 'took' && windows.pending?.kind == 'ask' && windows.pending.n == message.n && windows.pending.to == message.id) _send_cancel(windows, null, true)
    }
    const still_temp = !!windows.ask_link && windows.ask_link === _send_since()
    if (partner && (!prevPartner || (_send_on() && partner !== prevPartner)) && replies === saidBefore && !still_temp) windows.say('hello')
    if (partner && !still_temp) _send_sync_shown(windows, partner)
    if (prevPeer?.target != null && nextTarget == null && !_window_target() && accepts(message.id) && ((message.type == 'selected' && !message.n && !message.item) || (message.type == 'took' && !matchedTook && !windows.shown))) {
      const top = (typeof window != 'undefined' ? window._page_top?.() : null) ?? document.querySelector('.header')?.offsetTop ?? 0
      const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
      if (scroller.scrollTop > top) _hold_scroll(scroller.scrollTop)
    }
    if (lcChanged || yielded || look() != before || windows.shown !== prevShown) _bin_buttons(_selected_item())
    log_windows()
  }
  const acted = () => { windows.acted++ }
  for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate', 'resize']) window.addEventListener(type, acted, { capture: true, passive: true })
  if (typeof visualViewport != 'undefined') visualViewport?.addEventListener?.('resize', acted)
  // A sleep is not silence: when this window's own clock jumped past RESUME_GAP_MS (sleep or
  // freeze) or stepped back, every peer's `seen` shifts by the same gap to keep its age.
  // Observed at every use, every beat and every choice of a partner, which is also the first thing
  // that a received message does.
  const awake = (now = Date.now()) => {
    const gap = now - (windows.tick ?? now)
    windows.tick = now
    if (gap < 0 || gap > RESUME_GAP_MS) for (const p of windows.peers.values()) p.seen += gap
  }
  windows.awake = awake
  // on a coarse-pointer device, emit one numbers-only record line via the item's `warn` ~30 s
  // after start and again when the live peer count changes (at most once in 10 minutes), skipping
  // a lone wide window (!peers && w >= 500) before recording state so its first join still logs
  let log_ready = false
  let log_at = -Infinity
  let log_peers = null
  const coarse_pointer = () => {
    try { return !!window.matchMedia?.('(pointer: coarse)')?.matches } catch { return false }
  }
  const log_windows = (now = Date.now()) => {
    if (!log_ready || windows.hidden || _notify_account_left() || _notify_fixed_view() || !coarse_pointer()) return
    awake(now)
    let peers = 0
    for (const p of windows.peers.values()) if (now - p.seen <= SEND_STALE_MS) peers++
    const w = Math.round(Number(window.innerWidth) || 0)
    if (!peers && w >= 500) return
    if (peers === log_peers || now - log_at < SEND_LOG_LIMIT_MS) return
    log_peers = peers
    log_at = now
    const bar = document.querySelector('.key-buttons-guests')
    let btn = bar && !bar.hidden ? [...bar.children].find(b => (b.dataset?.guest ?? b.getAttribute?.('data-guest')) == 'window' && !b.hidden) : null
    if (!btn) {
      const ownBar = document.querySelector('.todoer-bin-buttons')
      btn = ownBar && !ownBar.hidden ? ownBar.querySelector('button.window') : null
      if (btn?.hidden) btn = null
    }
    const r = btn?.getBoundingClientRect?.()
    const edge = btn && r && r.width > 0 && r.height > 0 && Number.isFinite(r.right) ? ` in=${Math.round(w - r.right)}` : ''
    if (typeof warn == 'function') warn(`todoer windows: peers=${peers} link=${_send_linked() ? 1 : 0} btn=${btn ? 1 : 0}${edge} w=${w}`)
  }
  const used = () => {
    windows.used = Date.now()
    awake(windows.used)
    if (windows.used - windows.said < 1000) return
    windows.said = windows.used
    windows.say('hello')
  }
  window.addEventListener('focus', used)
  document.addEventListener('pointerdown', used, { capture: true, passive: true })
  document.addEventListener('keydown', used, true)
  window.addEventListener('pagehide', () => {
    windows.say('bye')
    windows.hidden = true
  })
  window.addEventListener('pageshow', e => {
    if (!windows.hidden) return
    windows.hidden = false
    if (e?.persisted) windows.say('who')
  })
  let drawn = look()
  setInterval(() => {
    if (_notify_account_left()) return _send_retire(windows)
    awake()
    windows.say('hello')
    // leave the shown row and bin buttons alone while a provisional link waits for an answer
    if (windows.ask_link && windows.ask_link === _send_since()) return
    // the shown row is reconciled at every beat, not only when the link's status changed: after a
    // sleep the status can read as before although the other window is gone (a no-op otherwise)
    const moved = _send_sync_shown(windows)
    if (moved || look() != drawn) _bin_buttons(_selected_item())
    drawn = look()
    log_windows()
  }, SEND_HELLO_MS)
  setTimeout(() => {
    log_ready = true
    log_windows()
  }, SEND_LOG_START_MS)
  windows.say('who')
}

// holds this window's scroll position for 15 timer steps (Math.ceil(SEND_HOLD_MS / SEND_HOLD_STEP_MS);
// stepped so a busy page spends one step rather than the whole budget, which can take longer than
// 1.5 s). Owner inputs, history steps, and viewport resizes end it at once
const SEND_HOLD_MS = 1500
const SEND_HOLD_STEP_MS = 100
function _send_steps(uid, done) {
  let left = Math.ceil(SEND_HOLD_MS / SEND_HOLD_STEP_MS)
  let timer = null
  const step = () => {
    if (_notify_account_left() || _send_account() !== uid) return done()
    if (--left > 0) timer = setTimeout(step, SEND_HOLD_STEP_MS)
    else done()
  }
  timer = setTimeout(step, SEND_HOLD_STEP_MS)
  return () => clearTimeout(timer)
}

// announces an intentional jump scroll BEFORE the scroll position is written so Page-mode
// overlays (e.g. #key_buttons' placed toolbar) can hide before the jumped frame paints.
// Dispatched only on jumps — never on place-keeping corrections (height compensation or
// scroll-position holds at the current position).
const JUMP_EVENT = 'mindpage-jump'
function _announce_jump() {
  if (typeof window == 'undefined' || typeof window.dispatchEvent != 'function') return
  try {
    const Ev = typeof Event == 'function' ? Event : window.Event
    window.dispatchEvent(typeof Ev == 'function' ? new Ev(JUMP_EVENT) : { type: JUMP_EVENT })
  } catch (e) {}
}

// holds this window's scroll position against the app's no-target scroll-up when giving up a
// target (both-targets row click -> SEND_LIST_QUERY or ''); ends immediately on any owner input,
// history step, resize, or after the 15 timer steps
function _hold_scroll(top) {
  const windows = window._todoer_windows
  windows?.hold?.()
  window._todoer_scroll_hold?.()
  const uid = _send_account()
  const vv = typeof visualViewport != 'undefined' ? visualViewport : null
  const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
  const put = () => {
    if (_notify_account_left() || _send_account() !== uid) return end()
    if (scroller.scrollTop != top) scroller.scrollTop = top
  }
  const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'popstate', 'resize']
  const end = e => {
    stop()
    document.removeEventListener('scroll', put, true)
    inputs.forEach(type => window.removeEventListener(type, end, true))
    vv?.removeEventListener?.('resize', end)
    if (windows?.hold === end) windows.hold = null
    if (window._todoer_scroll_hold === end) window._todoer_scroll_hold = null
    if (e?.type == 'keydown') put()
  }
  const stop = _send_steps(uid, end)
  document.addEventListener('scroll', put, { capture: true, passive: true })
  inputs.forEach(type => window.addEventListener(type, end, { capture: true, passive: true }))
  vv?.addEventListener?.('resize', end)
  if (windows) windows.hold = end
  window._todoer_scroll_hold = end
  put()
  return end
}

// the scroll position a linked window takes for the selected row of `item` (the owner,
// 2026-11-25: "it should probably prefer to scroll to top and only scroll down if the row would
// be out of view, and in that case try to scroll it well inside the viewport, maybe 20% or so to
// leave some margin for additional rows below", "by top of page i mean top of mindbox, not the
// padding above it", and later: "the list window (in linked windows) should not always
// scroll-to-top on selection; only when the selected row is not visible. i know i asked for the
// scroll-to-top behavior but i thought it was implicit that we would not scroll unnecessarily"):
// `top` (where the window stands) whenever the row is wholly in view there (below the window's
// upper edge and above the visible strip of buttons that overlaps the row's width, key_buttons
// pieces or todoer's own buttons, or above the window's lower edge where no strip overlaps; a
// row that touches an edge counts as in view), or for an item without a row; else, for a row
// that is clipped or out of view, the app's top position (where the box stands at the window's
// upper edge) wherever the row shows from there clear of that strip with SEND_ROW_EDGE above it
// (SEND_ROW_FOOT where none overlaps); else the position that puts the row's lower edge at
// SEND_ROW_DEPTH of the window's height or SEND_ROW_EDGE above that strip, whichever is higher up
// the window, so that the next
// rows show below it without falling behind a two-floor strip on a low narrow window. (Until
// then the window stayed where it was and moved by the least that showed the row: the owner, of
// walking a long list with the keys, "ok yes we should do that, the list is already getting
// long")
const SEND_ROW_EDGE = 8 // px kept between the row and the window's top edge (and above the buttons' strip)
const SEND_ROW_FOOT = 64 // fallback px kept free at the window's lower edge where no overlapping strip is visible
const SEND_ROW_DEPTH = 0.8 // a row out of view from the top: its lower edge at this part of the window's height
const _ROW_STRIP_SEL = '.key-buttons-bg-pane,.key-buttons-bg-floor,.key-buttons-guests,.key-buttons-nav,.key-buttons-reload,.key-buttons,.todoer-bin-buttons'
// the top, in the window, of the visible strip of buttons that overlaps the row's width (null where
// none does): one scan for both questions below, whether a row is in view and where a row lands
function _row_strip_top(box) {
  if (typeof document == 'undefined' || !box) return null
  const left = box.left ?? 0
  const right = box.right ?? left + (box.width ?? 0)
  let top = Infinity
  for (const el of document.querySelectorAll(_ROW_STRIP_SEL)) {
    if (el.hidden || el.closest?.('[hidden]') || el.classList?.contains('keyboard')) continue
    const r = el.getBoundingClientRect?.()
    if (!r || !(r.width > 0) || !(r.height > 0)) continue
    if (right > left && (r.right <= left || r.left >= right)) continue
    if (r.top < top) top = r.top
  }
  return top < Infinity ? top : null
}
// what a row that has to be placed is kept clear of at the window's lower edge: the strip with
// SEND_ROW_EDGE above it, or SEND_ROW_FOOT where no strip overlaps the row
function _row_view_foot(box, strip = _row_strip_top(box)) {
  return strip != null ? Math.max(0, innerHeight - strip + SEND_ROW_EDGE) : SEND_ROW_FOOT
}

function _row_view_top(item, top) {
  const box = _bin_row(item)?.row?.getBoundingClientRect?.()
  if (!box || !box.height) return top
  const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
  const y = box.top + scroller.scrollTop // the row's place in the page, whatever the position now
  const strip = _row_strip_top(box)
  // wholly readable where the window stands: no move. The window's own upper edge, and the actual
  // top of the strip (the window's lower edge where none overlaps): the margins are for a row
  // that has to be placed, not for deciding whether to move
  if (y >= top && y + box.height <= top + (strip ?? innerHeight)) return top
  const foot = _row_view_foot(box, strip)
  const home = (typeof window != 'undefined' ? window._page_top?.() : null) ?? document.querySelector('.header')?.offsetTop ?? 0 // the app's top position
  if (y < home + SEND_ROW_EDGE) return Math.max(0, y - SEND_ROW_EDGE) // (a row above the box: no list stands there)
  if (y + box.height <= home + innerHeight - foot) return home
  const low = Math.min(SEND_ROW_DEPTH * innerHeight, innerHeight - foot)
  return Math.max(home, Math.round(y + box.height - low))
}

function _move_to_row(item) {
  const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
  const top = scroller.scrollTop
  const to = _row_view_top(item, top)
  if (to == top) return
  window._todoer_windows?.hold?.()
  if (typeof _announce_jump == 'function') _announce_jump()
  typeof _scroll_to == 'function' ? _scroll_to(to) : scroller.scrollTo(0, to)
}

// opens `item` as this window's target and marks `selection` (or `_select_range` when `checked`)
function _open_here(item, selection, checked = false) {
  const ranged = Array.isArray(selection)
  if (typeof item.select != 'function') {
    const select = ranged ? item.text.slice(...selection) : selection
    MindBox.set(item.name, select ? { scroll: true, select } : { scroll: true })
    if (typeof _sync_last_change == 'function') _sync_last_change(item)
    return true
  }
  if (!item.select()) return false
  // aim the in-place last-change view synchronously in the same turn as select() so Svelte swaps
  // straight into the change view (or its loading frame) without mounting the item's own drawing
  if (typeof _sync_last_change == 'function') _sync_last_change(item)
  if (checked) _select_range(item, ranged ? selection : null)
  else if (selection) MindBox.select_in_target(selection)
  return true
}

// selects a row's item: if linked with a live partner and listed (waiting for its first save if
// unsaved), keeps/becomes the list window when this window has no target or both have targets
// (or when `force_other` is true from a Shift+click, which also links if unlinked and forces
// this window to become the list regardless of the other window's state), giving our target up
// to SEND_LIST_QUERY or '' if it names a target with a short hold against no-target scroll-up,
// and asks the partner to show it; otherwise opens locally (and tells a no-target partner
// unasked, or asks `who` when alone & on)
function _select_item(item, selection, checked = false, force_other = false, no_other = false, row_click = false) {
  if (typeof window != 'undefined') window._todoer_after_render = null
  const windows = typeof window != 'undefined' ? window._todoer_windows : null
  const can_link = !!windows && !windows.hidden && !_notify_fixed_view() && !_notify_account_left()
  const listed = !!item && typeof _bin_row == 'function' && !!_bin_row(item)
  const shift = !!force_other && !!item?.saved_id
  if (!shift && windows && windows.ask_link && typeof _send_since == 'function' && windows.ask_link === _send_since() && typeof _send_cancel == 'function')
    _send_cancel(windows)
  let to = can_link && typeof _send_partner == 'function' ? _send_partner() : null
  if (shift && !to && listed && can_link && typeof _send_linked == 'function' && !_send_linked() && typeof _send_peer == 'function' && _send_peer() && typeof _send_toggle == 'function') {
    _send_toggle(true, true)
    to = _send_partner()
    if (to) windows.ask_link = _send_since()
  }
  const own = typeof _window_target == 'function' ? _window_target() : null
  const mine = !!own
  if (to && listed && (shift || !mine || windows.peers.get(to)?.target)) {
    if (no_other) return false
    const acted = windows.acted
    const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
    const top = scroller.scrollTop
    const uid = _send_account()
    const hold = mine ? _hold_scroll(top) : null
    if (mine) { MindBox.elem?.blur?.(); MindBox.set(_window_target(SEND_LIST_QUERY) ? '' : SEND_LIST_QUERY) }
    if (item.saved_id) _send_ask(item, { fallback: true, selection, checked, shift })
    else _send_selected(item, false, null, true, selection, checked)
    _sync_marks(item, true)
    _bin_buttons(_selected_item())
    if (mine)
      _update_dom().then(() => {
        if (windows.hold !== hold || (windows.shown !== item.saved_id && windows.shown !== item.id) || windows.acted !== acted || _notify_account_left() || _send_account() !== uid) return
        const to_y = _row_view_top(item, top)
        if (to_y != top) {
          if (typeof _announce_jump == 'function') _announce_jump()
          _hold_scroll(to_y)
        }
      })
    else _move_to_row(item)
    return true
  }
  if (windows && !to && listed && typeof _send_on == 'function' && _send_on() && !_notify_fixed_view() && !_notify_account_left()) {
    windows.last = null
    windows.reported = null
    windows.say('who')
  }
  windows?.hold?.()
  if (windows) windows.shown = null
  if (
    row_click &&
    !to &&
    own?.id !== item?.id &&
    typeof item?.select == 'function' &&
    (typeof _notify_fixed_view != 'function' || !_notify_fixed_view()) &&
    typeof _announce_jump == 'function'
  )
    _announce_jump()
  if (!_open_here(item, selection, checked)) return false
  if (to && typeof _send_selected == 'function') _send_selected(item)
  return true
}

// selects a stretch of `item` by its offsets in the item's raw text (`range`: [start, end], or
// null for none), as the core's select_in_target does for a text it has found: in an already
// open editor, else as the selection the editor takes when it later opens (the container's
// data-selection, which the editor consumes on its mount), never opening an editor itself. All
// of it only once the page's update has been applied AND its target is this item. The stretch
// must still stand there (in an open editor: in what the editor holds, which can be a draft
// typed since). Without a stretch that stands, a selection that an earlier click left on the
// closed item is taken back, so that a later edit does not open on old offsets
function _select_range(item, range) {
  const stretch = range ? item.text.slice(...range) : null
  _update_dom().then(() => {
    const target = document.querySelector('.container.target')
    if (!target || target.getAttribute('data-item-id') != item.id) return
    const stands = !!range && item.text.slice(...range) == stretch
    const textarea = target.querySelector('textarea') // already editing?
    if (textarea) {
      if (!stands) return
      const [from, to] = range.map(offset => _zwsp_offset(textarea.value, offset))
      if (textarea.value.slice(from, to).split(String.fromCharCode(0x200b)).join('') != stretch) return
      textarea.focus()
      textarea.setSelectionRange(from, to)
      return
    }
    if (stands) target.setAttribute('data-selection', range.join(','))
    else target.removeAttribute('data-selection')
  })
}

// a notification's click: this window forward (the browser grants the click's activation to the
// window that showed it), then the item targeted as its row's click does: its name (the unique
// label, else the id reference), a todo's line selected (a chat is targeted alone); false for an
// item deleted meanwhile or when an open snooze picker belongs to another item
function _notify_click(id) {
  window.focus()
  if (typeof id != 'string' || !id) return false
  const item = _item(id, { silent: true })
  if (!item || _notify_snooze_blocks(item)) return false
  const text = item.tags_visible?.includes('#todo') ? _extract_todo_snippet(item) : null
  if (!_select_item(item, text ? _todo_line(text) : null)) return false
  try {
    if (typeof window != 'undefined' && typeof window._focus == 'function') window._focus()
  } catch (e) {}
  return true
}

// whether this window is a fixed shared view (fallback check when an item lacks `item.select`; on
// current app builds `item.select()` directly refuses selection on fixed views with zero side effects)
function _notify_fixed_view() {
  try {
    const search = typeof location != 'undefined' ? location.search : ''
    return !!search && !!new URLSearchParams(search).get('shared')
  } catch (e) {
    return false
  }
}

// posts a worker-relay message synchronously when a worker handle is at hand (event.source, else
// controller, else active registration)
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

// acknowledges receipt of a worker-relayed click synchronously when a worker handle is at hand
// (event.source, else controller, else active registration) so the worker can focus this window
// and delete the stored click
function _notify_ack(id, source = null) {
  if (typeof id != 'string' || !id) return false
  return _notify_post({ type: NOTIFY_CLICK_RECEIVED, id }, source)
}

// whether the clicked item is currently rendered as a target in this window's applied view, read
// from the app's own rendered super-container via `item.elem` (which marks every target, including
// secondary targets in multi-target queries and case-varied id terms)
function _notify_is_target(item) {
  const el = item?.elem
  return !!el?.classList?.contains('target') && !el.classList.contains('hidden')
}

// marks a todo line and scrolls an already-shown target item into view (outside the app's scroll
// band) without calling item.select() or MindBox.set(), keeping the box, history, and any
// unfinished draft intact; rechecks target identity via `item.elem` when the deferred DOM update runs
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
    const top = (typeof window != 'undefined' ? window._page_top?.() : null) ?? (header ? header.offsetTop : 0)
    const vh = typeof visualViewport != 'undefined' && visualViewport ? visualViewport.height : typeof innerHeight == 'number' ? innerHeight : 0
    const scroller = (typeof window != 'undefined' ? window._scroller?.() : null) ?? document.body
    if (vh > 0 && (sup.offsetTop < scroller.scrollTop || sup.offsetTop > scroller.scrollTop + vh - 200)) {
      const y = Math.max(top, sup.offsetTop - vh / 4)
      if (typeof _announce_jump == 'function') _announce_jump()
      typeof _scroll_to == 'function' ? _scroll_to(y) : scroller.scrollTo(0, y)
    }
  })
}

// handles a discovery query or click relayed by the app's service worker (attached on EVERY
// window, not only the elected one): leaves unrelated, foreign, and left-account messages silent.
// On a discovery query (`query`), answers with `status` ({ showing, canHandle }) from the page as
// it stands with zero side effects (no mark, scroll, selection, focus, or handled-id memory).
// On an ordinary click, answers `received` ONLY when this window can act on the click — the test
// notification (no item), a duplicate id already handled here, or an item present and selectable
// here (a fixed, shared view refuses selection and stays silent). Where the clicked item is
// already a rendered target in this view, marks and scrolls alone without calling `item.select()`
function _on_notify_message(event) {
  if (_notify_account_left()) return false
  const msg = event?.data
  if (!msg || typeof msg != 'object') return false
  const quiet = _notify_quiet_kind(msg.type)
  const is_query = quiet ? quiet[1] : msg.type == NOTIFY_CLICK_QUERY
  if (!quiet && !is_query && msg.type != NOTIFY_CLICK_TYPE) return false
  const data = msg.data
  if (!data || typeof data != 'object' || data.source != 'todoer') return false
  const source = event?.source ?? null
  const id = typeof msg.id == 'string' && msg.id ? msg.id : null
  const handled = (_todoer.store.notify_handled ??= new Set())
  const remember = () => { if (id && (handled.add(id), handled.size > 50)) handled.delete(handled.values().next().value) }
  const focus_window = () => {
    window.focus()
    try {
      if (typeof window != 'undefined' && typeof window._focus == 'function') window._focus()
    } catch (e) {}
  }
  const select_item = item => {
    const text = item.tags_visible?.includes(_NOTIFY_TODO_TAG) ? _extract_todo_snippet(item) : null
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
    return true
  }
  if (quiet) {
    const kind = quiet[0]
    if (msg.action !== kind) return false
    const item = _talk_saved_item(data.item)
    const seen = !!id && handled.has(id)
    const writable = !!item && !window._readonly && !_notify_fixed_view() && (kind == 'talk' || _corpus_current(window))
    const caps = writable && kind == 'done' ? _notify_write_caps() : null
    const list = caps ? _todo_list(item) : null
    const bell = writable && kind == 'bell' ? _notify_bell_match(item, data.bell) : null
    const snooze = writable && kind == 'snooze' && !_notify_snooze_busy() && Object.hasOwn(data, 'snooze') ? _notify_snooze_match(item, data.snooze) : null
    const ready = kind == 'talk' ? writable && _talk_can_bg_text() : kind == 'done' ? !!list && _LIST_BINS[list].includes('done') : kind == 'bell' ? !!bell : !!snooze
    if (is_query) {
      if (!id) return false
      const showing = !seen && ready && _notify_is_target(item)
      _notify_post({ type: NOTIFY_CLICK_STATUS, id, showing, canHandle: seen || ready }, source)
      return true
    }
    if (seen) {
      _notify_ack(id, source)
      return true
    }
    if (!ready) return false
    if (kind == 'snooze') {
      if (!select_item(item)) return false
      _notify_ack(id, source)
      focus_window()
      if (!_notify_snooze_busy() && _notify_snooze_match(item, snooze)) _notify_open_snooze(item, snooze)
      return true
    }
    remember()
    _notify_ack(id, source)
    if (kind == 'talk') _talk_notify_run(item, data.reason)
    else if (kind == 'done') {
      const shown = _visible(_extract_todo_snippet(item) ?? item.name ?? '').replace(/\s+/g, ' ')
      _complete_todo(item, _todo_log_text(item, list == 'snoozed'), { report: why => _notify_done_notice(item, 'refused', `todo was not completed: ${why}`, shown), max_whole: caps.whole, log: text => _notify_log_done(item, text, shown) })
    }
    else if (bell.kind == 'todo' ? _clear_bell(item, bell.count) : _clear_waiting(item, bell.key)) _rerender_todoer_widgets()
    return true
  }
  if (msg.action !== undefined && msg.action !== '') return false
  if (is_query) {
    if (!id) return false
    if (handled.has(id) || !data.item) {
      _notify_post({ type: NOTIFY_CLICK_STATUS, id, showing: false, canHandle: true }, source)
      return true
    }
    const item = typeof data.item == 'string' ? _item(data.item, { silent: true }) : null
    const canHandle = !!item && !_notify_fixed_view() && !_notify_snooze_blocks(item)
    const showing = canHandle && _notify_is_target(item)
    _notify_post({ type: NOTIFY_CLICK_STATUS, id, showing, canHandle }, source)
    return true
  }
  if (id && handled.has(id)) {
    _notify_ack(id, source)
    return true
  }
  if (!data.item) {
    remember()
    _notify_ack(id, source)
    focus_window()
    return true
  }
  if (typeof data.item != 'string') return false
  const item = _item(data.item, { silent: true })
  if (!item || _notify_snooze_blocks(item) || !select_item(item)) return false
  _notify_ack(id, source)
  focus_window()
  return true
}

// tells each newly confirmed service worker that this window's listener stands and its items are
// loaded: subscribes immediately to the page's `mindpage:notificationclick:relay` event so worker
// replacement (old active -> new confirmed active) sends `ready` whenever todoer's current click
// listener stands and items are loaded, posts `ready` immediately when a confirmed worker already
// stands, and — when welcome ran on an unconfirmed cached corpus (`window._server_confirmed === false`) —
// schedules a one-time retry once the server confirms the corpus so clicks targeting items absent
// from cache are drained when those items arrive. Returns whether `ready` was posted immediately
function _notify_ready() {
  if (typeof window == 'undefined' || window._shared_origin || _notify_account_left()) return false
  if (!_todoer.store.notify_seen || !_ensure_notify_listener()) return false
  const prev = window._todoer_notify_ready_listener
  if (typeof prev == 'function') {
    try {
      window.removeEventListener?.(NOTIFY_CLICK_RELAY, prev)
    } catch (e) {}
  }
  let lastWorker = null
  const sendReady = (force = false) => {
    if (typeof window == 'undefined' || window._shared_origin) return false
    if (typeof window._todoer_notify_listener != 'function' || !_todoer.store.notify_seen) return false
    const worker = _notify_confirmed_worker()
    if (!worker || (!force && worker === lastWorker)) return false
    try {
      worker.postMessage({ type: NOTIFY_CLICK_READY })
      lastWorker = worker
      return true
    } catch (e) {
      return false
    }
  }
  const onRelay = () => {
    sendReady()
  }
  try {
    window.addEventListener?.(NOTIFY_CLICK_RELAY, onRelay)
    window._todoer_notify_ready_listener = onRelay
  } catch (e) {}
  const sent = sendReady()
  // (the wait the pusher's and the sharer's welcome use: when_server_confirmed, util/core.js;
  // guarded for an older installed #util/core that predates the helper)
  if (window._server_confirmed === false && typeof when_server_confirmed == 'function')
    when_server_confirmed(_todoer, 'notify_ready_confirmed', () => void sendReady(true))
  return sent
}

// this window's id in the device's election (session-lived)
const _notifier_id = () => (_todoer.store.notifier_id ??= _command_id())

// the election record a window stored ({id, time}), or null for none or an unreadable one
function _notifier_parse(stored) {
  try {
    const record = stored ? JSON.parse(stored) : null
    return record?.id && typeof record.time == 'number' ? record : null
  } catch (e) {
    return null
  }
}

// the device's election, shared by its windows through localStorage (one browser profile): 'me'
// when this window holds a fresh record, 'other' when another window does, 'vacant' when none
// does or the record is older than NOTIFIER_STALE_MS (a closed or discarded window, or one
// asleep: the elected window refreshes its record every NOTIFIER_REFRESH_MS and releases it when
// its page hides for good, see _start_notifier; after a sleep the first window with something to
// notify takes a vacant election, the owner's next focus or gesture restoring the last-used rule).
// A read and a claim are two storage operations: two windows claiming at once are best effort
function _notifier_step({ record, me, now, stale = NOTIFIER_STALE_MS }) {
  if (!record || !(now - record.time < stale)) return 'vacant'
  return record.id == me ? 'me' : 'other'
}

// the stored election record's text, null without storage
function _notifier_stored() {
  try {
    return localStorage.getItem(NOTIFIER_KEY)
  } catch (e) {
    return null
  }
}

// claim the election for this window (a focus or a gesture: the last-used window), an own record
// refreshed once per NOTIFIER_REFRESH_MS (a stamp per keystroke would be noise); `refresh`
// renews an own record alone (the heartbeat; a stale own record too: a window back from sleep
// keeps its election unless another window claimed the vacancy first) and claims nothing. false
// without storage
function _claim_notifier(refresh = false) {
  const record = _notifier_parse(_notifier_stored())
  const now = Date.now()
  const step = _notifier_step({ record, me: _notifier_id(), now })
  if (refresh && record?.id != _notifier_id()) return false
  if (step == 'me' && now - record.time < NOTIFIER_REFRESH_MS) return true
  try {
    localStorage.setItem(NOTIFIER_KEY, JSON.stringify({ id: _notifier_id(), time: now }))
    return true
  } catch (e) {
    return false
  }
}

// whether this window notifies: the elected one; a vacant election is claimed by the window that
// asks first; without storage every window notifies (the notification's tag collapses them)
function _notifier_elected() {
  const step = _notifier_step({ record: _notifier_parse(_notifier_stored()), me: _notifier_id(), now: Date.now() })
  if (step == 'other') return false
  if (step == 'vacant') _claim_notifier()
  return true
}

// this window's page hiding for good (a close, a navigation away): its election released
function _release_notifier() {
  if (_notifier_step({ record: _notifier_parse(_notifier_stored()), me: _notifier_id(), now: Date.now() }) != 'me') return false
  try {
    localStorage.removeItem(NOTIFIER_KEY)
    return true
  } catch (e) {
    return false
  }
}

// size of one plain main todoer list (main todos plus waiting reply/item rows), or null while unready
function _badge_count() {
  if (!_todoer.store?.reply_seen) return null
  const kept = _todoer._global_store
  if (!kept?.rows_base || !kept.items_base) return null
  if (!_corpus_current(window)) return null
  if (_talk_alt_held()) {
    _todoer.store.badge_held = true
    return null
  }
  _todoer.store.badge_held = false
  let count = 0
  for (const item of _items()) {
    const listed = item.tags_visible?.includes('#todo') ? _todo_list(item) == 'main' : !!_waits(item)
    if (listed) count++
  }
  return count
}

function _badge_register() {
  if (typeof window == 'undefined' || typeof window._push_badge != 'function') return false
  const live = _item('#todoer', { silent: true })
  const hash = _todoer_hash
  if (!live || live.id != _todoer.id || hash == null || live.deephash !== hash) return false
  const id = _todoer.id
  window._push_badge(() => {
    const cur = _item('#todoer', { silent: true })
    if (!cur || cur.id != id || cur.deephash !== hash) return undefined
    return _badge_count()
  })
  return true
}

function _badge_schedule() {
  if (typeof window == 'undefined' || typeof window._push_badge != 'function') return
  if (typeof document != 'undefined' && document.visibilityState != 'visible') return
  _todoer.dispatch_task(
    'badge',
    () => {
      if (typeof window != 'undefined' && typeof window._push_badge == 'function') window._push_badge()
    },
    0
  )
}

// the notifier at welcome: the baseline of every todo's projection and list and snooze and of
// every chat's bridge replies (what stands then never notifies: a reload replays nothing the owner saw), the election's listeners once per
// page (an update of this item re-evaluates the script; the first evaluation's listeners keep
// working on the same store) and the minute task: the elected window's heartbeat and the scan
function _start_notifier() {
  const seen = (_todoer.store.notify_seen = {})
  const snoozes = (_todoer.store.snooze_seen = {})
  const replies = (_todoer.store.reply_seen = {})
  const item_seen = (_todoer.store.item_seen = {})
  const arrival = (_todoer.store.arrival_seen = new Map())
  const wrote = _item_writes()
  if (wrote) {
    for (const [id, entry] of Object.entries(wrote)) {
      if (entry && typeof entry == 'object' && !Array.isArray(entry) && typeof entry.at == 'number' && Number.isFinite(entry.at))
        item_seen[id] = entry.at
    }
  }
  each(_items(), item => {
    arrival.set(item.id, 0)
    const { replies: count, last, footer } = _vault_replies(item.read())
    if (count) replies[item.id] = { replies: count, footer, last }
    if (!item.tags.includes('#todo')) return
    const state = _task_state(item)
    seen[item.id] = _seen_record(state, _list_of(item, state))
    snoozes[item.id] = _snooze_record(item)
  })
  if (!window._todoer_notifier) {
    window._todoer_notifier = true
    window.addEventListener('focus', () => void _claim_notifier())
    document.addEventListener('pointerdown', () => void _claim_notifier(), { capture: true, passive: true })
    document.addEventListener('keydown', () => void _claim_notifier(), true)
    window.addEventListener('pagehide', () => void _release_notifier())
    window.addEventListener('vault-agent-marks', () => void queueMicrotask(_notify_unmarked)) // an agent's marks were applied: the alerts that waited for one, once the turn has settled
    if (document.hasFocus()) _claim_notifier()
  }
  _start_windows()
  _ensure_notify_listener()
  // the rows for replies (_waits) read this tab's records, which exist only now
  _dnd_sync(false)
  if (_rows_start() && Object.keys(replies).some(id => _waits(_item(id, { silent: true })))) _rerender_todoer_widgets()
  _notify_ready()
  _badge_register()
  _todoer.dispatch_task(
    'notifier',
    () => {
      _claim_notifier(true)
      _scan_notify()
      _rows_start()
      _badge_schedule()
      if (typeof document != 'undefined' && typeof document.querySelectorAll == 'function') {
        const now = Date.now()
        const redraws = new Set()
        const pressing = !!(document.querySelector?.('.todoer-widget.dragging') || (typeof Sortable != 'undefined' && Sortable.dragged?.closest?.('.todoer-widget')))
        for (const mark of document.querySelectorAll('.todoer-widget mark.age.wake')) {
          const widget = mark.closest?.('.todoer-widget') ?? null
          if (widget && redraws.has(widget)) continue
          if (typeof mark._work_until == 'number' && now >= mark._work_until) {
            if (_sync_busy_mark(mark, now, widget, redraws, pressing)) continue
          }
          if (mark._wake_left_el) {
            const busy = typeof mark._busy == 'boolean' ? mark._busy : !!mark.classList.contains?.('busy')
            const next_left = busy ? '' : ' ' + _wake_left(mark._wake_at, now)
            if (mark._wake_left_el.textContent !== next_left) {
              if ((pressing || widget?.classList?.contains?.('dragging')) && widget?._rerender) {
                redraws.add(widget)
                continue
              }
              mark._wake_left_el.textContent = next_left
            }
          }
          if (typeof mark._wake_title != 'function') continue
          const title = mark._wake_title(now)
          if (mark.title !== title) mark.title = title
        }
        for (const widget of redraws) widget._rerender()
      }
      if (typeof _sync_item_meta == 'function') _sync_item_meta()
    },
    NOTIFIER_REFRESH_MS,
    NOTIFIER_REFRESH_MS
  )
}
