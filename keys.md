#keys moves device-local API keys and tokens to another device through this item's encrypted hidden store.
- `/keys pack` copies this device's keys into the store (replacing any earlier pack), `/keys unpack` writes them into this device and clears the store, `/keys` shows what is packed and since when, and `/keys clear` empties the store.
- Only key names and times are ever shown; no key value is written to the item, shown in a modal, or logged.

```js_removed:keys.js
// keys.js
```

#_listen
