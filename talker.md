#talker adds in-page voice chat for MindPage (for phones and browsers without the voice extension).

- Sets `window._voice_talk` (with `supportsText = true`, and without `supportsBackgroundText`) only when no function is already defined there, so a browser extension wins.
- Shows a small round launcher button fixed near the bottom right above the key strip while the panel is closed and `#talker` owns `window._voice_talk` (hidden on read-only or shared pages). Tapping it opens the panel idle without starting the microphone.
- Streams microphone audio from the page to Soniox (`wss://stt-rt.soniox.com/transcribe-websocket`, model `stt-rt-v6`, 16 kHz mono PCM), narrows transcripts strictly to plain single-line text behind the `[voice] ` prefix, and drops empty transcripts or ones ending in `cancel message`.
- Sends new chats via `/vault` without opening the editor, and sends follow-ups as the next unused numeric child label when `window._customize_child` allows chat children on that item.
- Polls the created chat every two seconds (up to ten minutes) using the app's validated `vaultScan.candidates`, takes text above the first `---` line with light Markdown stripped (capped at 1,200 characters), requests speech from xAI (`https://api.x.ai/v1/tts`, voice `eve`), and plays it through the tap-unlocked audio element.
- Keeps API keys only in this browser's local storage (`mindpage_soniox_api_key` and `mindpage_xai_api_key`), asking in plain-text dialogs with autofill off when missing. After saving keys during a voice talk, tap **Talk** again so recording starts inside a fresh tap (sending supplied text proceeds immediately). Use the panel's **Keys** button when idle to inspect or forget saved keys.
- Stops recording (without sending) or playback if the page leaves the foreground.

```js_removed:talker.js
// talker.js
```

#_init #_welcome
