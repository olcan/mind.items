#keys moves device-local API keys and tokens to another device through this item's encrypted hidden store.
- Run one transfer at a time while both devices are online: `/keys pack` copies this device's keys and requests sync (replacing any earlier pack), `/keys unpack` writes them locally (confirming before replacing differing values) and requests cleanup, `/keys` shows this device's view, and `/keys clear` requests cleanup (or retries a failed clear).
- Only key names and times are shown; no key value is written to the item, shown in a modal, or logged. An unused pack persists until cleared.

```js_removed:keys.js
// keys.js
```

#_listen
