#talker adds in-page voice chat for MindPage (for phones and browsers without the voice extension).

- Prerequisites (not declared as automatic dependencies so `#talker` stays standalone): install `chat/vault` for new chats, and an item that defines `window._customize_child` (such as `todoer`) for follow-ups.
- Sets `window._voice_talk` (with `supportsText = true`, and without `supportsBackgroundText`) on writable non-shared pages only when no function is already defined there, so a browser extension wins.
- Shows a small round launcher button fixed near the bottom right above the key strip while the panel is closed and `#talker` owns `window._voice_talk` (hidden on read-only or shared pages). Tapping it opens the panel idle without starting the microphone.
- Streams microphone audio from the page to Soniox (`wss://stt-rt.soniox.com/transcribe-websocket`, authenticated via WebSocket subprotocol `['soniox-api-key', key]`, model `stt-rt-v6`, 16 kHz mono PCM), checks incoming live tokens against both saved keys and the active turn's keys before updating state or the panel, fails without sending if the microphone track ends or is muted involuntarily (a later unmute does not resume the turn), submits only after Soniox returns both its post-finalize final `<fin>` marker and its `finished` response within six seconds, in whichever frames they arrive (with no unfinalized tail and no lost audio), narrows transcripts strictly to plain single-line text behind the `[voice] ` prefix with no bare domains and every slash between letters or digits turned into a space (`and/or` becomes `and or`, `24/7` becomes `24 7`, all other slashes are dropped so saved text stays literal regardless of any device's shortcut hosts), and drops empty transcripts or ones ending in `cancel message`.
- Sends new chats via `/vault` without opening the editor, and sends follow-ups as the next unused numeric child label when `window._customize_child` allows chat children on that item.
- While the page is in the foreground, polls the created chat every two seconds (up to ten minutes) for the bridge publisher's canonical reply attached directly after the submitted user turn using the app's validated `vaultScan.candidates`, takes text above the first `---` line with light Markdown stripped (capped at 1,200 characters), requests speech from xAI (`https://api.x.ai/v1/tts`, voice `eve`), and plays it through the tap-unlocked audio element.
- Keeps API keys only in this browser's local storage (`mindpage_soniox_api_key` and `mindpage_xai_api_key`), asking in plain-text dialogs with autofill off when missing. After saving keys during a voice talk, tap **Talk** again so recording starts inside a fresh tap (sending supplied text proceeds immediately). Use the panel's **Keys** button when idle to inspect or forget saved keys.
- Stops recording (without sending), pauses reply polling, aborts any in-flight speech download, and stops playback if the page leaves the foreground (even if the item's code was just updated); pending waiting resumes once visible again.

```js_removed:talker.js
// talker.js
```

#_init #_welcome
