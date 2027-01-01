#!/usr/bin/env node
// plain-node table for the #wiki_links item (wiki_links.md, wiki_links.js; the vault's design
// notes/design/wiki_links.md 2.6): the command over a stub app (the setter's contract: the
// accepted config, null for a clearing, undefined for a refusal), what the store keeps and what
// it never keeps, the welcome and store-change applications, and the init block of the item
// text (the setting before the first render).
// run: node external/mind.items/tests/wiki_links_test.js
const fs = require('fs')
const path = require('path')
const vm = require('vm')

const src = fs.readFileSync(path.join(__dirname, '..', 'wiki_links.js'), 'utf8')
const item = fs.readFileSync(path.join(__dirname, '..', 'wiki_links.md'), 'utf8')
const init = item.match(/```js:js_init_removed\n([\s\S]*?)\n```/)
if (!init) throw new Error('no init block in wiki_links.md')

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

// use the app's real parseWikiLinksConfig when the app checkout sits beside mind.items
const appDir = process.env.MIND_PAGE_DIR || path.join(__dirname, '..', '..', 'mind.page')
const wikiLinksModPath = path.join(appDir, 'src', 'wiki_links.ts')
const parseConfig = fs.existsSync(wikiLinksModPath)
  ? require(wikiLinksModPath).parseWikiLinksConfig
  : value => {
      if (!value || typeof value != 'object') return null
      const url = typeof value.url == 'string' ? value.url.replaceAll('\u200b', '') : ''
      if (!/^[a-z][a-z0-9+.-]*:\/\/[^\s"'<>?#]+$/i.test(url)) return null
      const out = { url }
      if (value.root) out.root = String(value.root).replaceAll('\u200b', '')
      if (value.web) {
        const web = String(value.web).replaceAll('\u200b', '')
        if (!/^https:\/\/[^/\s"'<>\\?#]+\/.*\{path\}/.test(web) || web.includes('@')) return null
        out.web = web
      }
      return out
    }

const WEB = 'https://example.test/org/repo/blob/main/{path}'
const WEB2 = 'https://example.test/org/other/blob/main/{path}'

// the stub app: validates through parseConfig, tracks runtimeConfig (unchanged on refusal),
// records every call, and saves through save_global_store
const calls = { set: [], saves: [], alerts: [] }
const store = {}
let runtimeConfig = null
const ctx = {
  _this: { id: 'wiki-id', _global_store: store, save_global_store: opts => calls.saves.push(opts) },
  _set_wiki_links: value => {
    calls.set.push(value)
    if (value == null) {
      runtimeConfig = null
      return null
    }
    const parsed = parseConfig(value)
    if (!parsed) return undefined
    runtimeConfig = parsed
    return parsed
  },
  alert: text => calls.alerts.push(text),
}
vm.createContext(ctx)
vm.runInContext(src, ctx)
const reset = () => {
  calls.set.length = calls.saves.length = calls.alerts.length = 0
  for (const key of Object.keys(store)) delete store[key]
  runtimeConfig = null
}
const cmd = (args, ...words) => vm.runInContext('_on_command_wiki_links', ctx)(args, ...words) // the app passes the line, then its words; the item reads the line

// the command
reset()
check(
  'no setting: the usage',
  [cmd('', undefined), calls.alerts, calls.set, calls.saves],
  [undefined, ['wiki links: off (usage: /wiki_links <url> [root], /wiki_links web <template>|off)'], [], []]
)
reset()
check(
  'a url and a root: applied through the setter, the accepted config saved, reported',
  [cmd('x://h/f /r', 'x://h/f', '/r'), calls.set, store.wiki_links, runtimeConfig, calls.saves, calls.alerts],
  [
    undefined,
    [{ url: 'x://h/f', root: '/r' }],
    { url: 'x://h/f', root: '/r' },
    { url: 'x://h/f', root: '/r' },
    [{ invalidate_elem_cache: false }],
    ['wiki links: x://h/f under /r'],
  ]
)
check('shown afterwards', [cmd('', undefined), calls.alerts[1]], [undefined, 'wiki links: x://h/f under /r'])
reset()
check(
  'a url with the placeholder: its braces reach the setter and the store as typed',
  [cmd('x://h/link/{link} /r', 'x://h/link/{link}', '/r'), calls.set, store.wiki_links, calls.alerts],
  [
    undefined,
    [{ url: 'x://h/link/{link}', root: '/r' }],
    { url: 'x://h/link/{link}', root: '/r' },
    ['wiki links: x://h/link/{link} under /r'],
  ]
)
reset()
check(
  'a root with spaces: the rest of the line, not the second word',
  [cmd('x://h/f /Users/o c/v', 'x://h/f', '/Users/o', 'c/v'), store.wiki_links],
  [undefined, { url: 'x://h/f', root: '/Users/o c/v' }]
)
reset()
check(
  'a url alone: the root left out of the saved config',
  [cmd('x://h/f', 'x://h/f', undefined), store.wiki_links, calls.alerts],
  [undefined, { url: 'x://h/f' }, ['wiki links: x://h/f']]
)

// web transitions
reset()
check(
  'web <template> without an existing editor config: refused, neither runtime nor store changed',
  [cmd(`web ${WEB}`, 'web', WEB), calls.set, runtimeConfig, 'wiki_links' in store, calls.saves],
  [`/wiki_links web ${WEB}`, [], null, false, []]
)
reset()
check(
  'web off without an existing editor config: refused, neither runtime nor store changed',
  [cmd('web off', 'web', 'off'), calls.set, runtimeConfig, 'wiki_links' in store, calls.saves],
  ['/wiki_links web off', [], null, false, []]
)
reset()
check(
  'web with no argument: refused, neither runtime nor store changed',
  [cmd('web', 'web'), calls.set, runtimeConfig, 'wiki_links' in store, calls.saves],
  ['/wiki_links web', [], null, false, []]
)

reset()
cmd('vscode-insiders://editor.example/link/{link} /Users/dev/repo')
calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'web <template> with existing editor config: updates only web, saves accepted result, reports web',
  [cmd(`web ${WEB}`, 'web', WEB), calls.set, store.wiki_links, runtimeConfig, calls.saves, calls.alerts],
  [
    undefined,
    [{ url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB }],
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB },
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB },
    [{ invalidate_elem_cache: false }],
    [`wiki links: vscode-insiders://editor.example/link/{link} under /Users/dev/repo (web: ${WEB})`],
  ]
)
check(
  'showing the setting includes web',
  [cmd('', undefined), calls.alerts[1]],
  [undefined, `wiki links: vscode-insiders://editor.example/link/{link} under /Users/dev/repo (web: ${WEB})`]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'web <new-template> replaces only web, preserving url and root',
  [cmd(`web ${WEB2}`, 'web', WEB2), store.wiki_links, runtimeConfig, calls.saves.length],
  [
    undefined,
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB2 },
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB2 },
    1,
  ]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'refused web template: neither runtime config nor saved store changes, command text returned',
  [
    cmd('web https:///{path}', 'web', 'https:///{path}'),
    store.wiki_links,
    runtimeConfig,
    calls.saves,
  ],
  [
    '/wiki_links web https:///{path}',
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB2 },
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB2 },
    [],
  ]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'updating <url> [root] preserves existing web',
  [
    cmd('vscode://editor.example/file /Users/dev/other', 'vscode://editor.example/file', '/Users/dev/other'),
    store.wiki_links,
    runtimeConfig,
    calls.saves.length,
    calls.alerts,
  ],
  [
    undefined,
    { url: 'vscode://editor.example/file', root: '/Users/dev/other', web: WEB2 },
    { url: 'vscode://editor.example/file', root: '/Users/dev/other', web: WEB2 },
    1,
    [`wiki links: vscode://editor.example/file under /Users/dev/other (web: ${WEB2})`],
  ]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'updating <url> without root keeps existing web in a rootless config',
  [cmd('vscode://editor.example/file', 'vscode://editor.example/file'), store.wiki_links, runtimeConfig, calls.alerts],
  [
    undefined,
    { url: 'vscode://editor.example/file', web: WEB2 },
    { url: 'vscode://editor.example/file', web: WEB2 },
    [`wiki links: vscode://editor.example/file (web: ${WEB2})`],
  ]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'web <template> on a rootless config sets web without adding root',
  [cmd(`web ${WEB}`, 'web', WEB), store.wiki_links, runtimeConfig],
  [undefined, { url: 'vscode://editor.example/file', web: WEB }, { url: 'vscode://editor.example/file', web: WEB }]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'a refused editor url preserves existing runtime config and store (web included)',
  [cmd('h/f /r', 'h/f', '/r'), store.wiki_links, runtimeConfig, calls.saves, calls.alerts],
  [
    '/wiki_links h/f /r',
    { url: 'vscode://editor.example/file', web: WEB },
    { url: 'vscode://editor.example/file', web: WEB },
    [],
    ['/wiki_links: refused h/f /r (a url is <scheme>://<host>/<path> without a query)'],
  ]
)

calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'web off removes only web (rootless config kept)',
  [cmd('web off', 'web', 'off'), store.wiki_links, runtimeConfig, calls.saves.length, calls.alerts],
  [undefined, { url: 'vscode://editor.example/file' }, { url: 'vscode://editor.example/file' }, 1, ['wiki links: vscode://editor.example/file']]
)

// web off with root kept, then off clears whole setting including web
reset()
cmd('vscode-insiders://editor.example/link/{link} /Users/dev/repo')
cmd(`web ${WEB}`)
calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'web off removes only web while keeping url and root',
  [cmd('web off', 'web', 'off'), store.wiki_links, runtimeConfig, calls.alerts],
  [
    undefined,
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo' },
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo' },
    ['wiki links: vscode-insiders://editor.example/link/{link} under /Users/dev/repo'],
  ]
)

cmd(`web ${WEB}`)
calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'off with trailing argument is refused without touching store or runtime',
  [cmd('off extra', 'off', 'extra'), calls.set, store.wiki_links, runtimeConfig, calls.saves],
  [
    '/wiki_links off extra',
    [],
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB },
    { url: 'vscode-insiders://editor.example/link/{link}', root: '/Users/dev/repo', web: WEB },
    [],
  ]
)

check(
  'off: clears the whole setting including web, saved, reported',
  [cmd('off', 'off'), calls.set, 'wiki_links' in store, runtimeConfig, calls.saves.length, calls.alerts[calls.alerts.length - 1]],
  [undefined, [null], false, null, 1, 'wiki links: off']
)

// saves only the setter's normalized accepted config (e.g. U+200B stripped from web)
reset()
cmd('vscode-insiders://editor.example/link/{link}')
calls.set.length = calls.saves.length = calls.alerts.length = 0
check(
  'accepted normalized web from setter is what gets stored',
  [cmd('web https://example.\u200btest/org/repo/blob/main/{path}'), store.wiki_links, runtimeConfig],
  [
    undefined,
    { url: 'vscode-insiders://editor.example/link/{link}', web: WEB },
    { url: 'vscode-insiders://editor.example/link/{link}', web: WEB },
  ]
)

// corrupted existing editor config in store: web subcommand refuses without mutating runtime or store
reset()
store.wiki_links = { url: 'not-a-url' }
runtimeConfig = { url: 'x://h/f' }
check(
  'web <template> with invalid existing editor config in store is refused',
  [cmd(`web ${WEB}`), store.wiki_links, runtimeConfig, calls.saves],
  [`/wiki_links web ${WEB}`, { url: 'not-a-url' }, { url: 'x://h/f' }, []]
)

// the applications from the store
reset()
store.wiki_links = { url: 'x://h/f', root: '/r', web: WEB }
vm.runInContext('_on_welcome()', ctx)
check('welcome applies the store (including web)', [calls.set, runtimeConfig], [[{ url: 'x://h/f', root: '/r', web: WEB }], { url: 'x://h/f', root: '/r', web: WEB }])
reset()
vm.runInContext('_on_welcome()', ctx)
check('welcome without a setting applies null', calls.set, [null])
reset()
store.wiki_links = { url: 'y://h/g', web: WEB }
check('a change of this item\'s store applies it (including web) and is handled', [vm.runInContext("_on_global_store_change('wiki-id')", ctx), calls.set], [true, [{ url: 'y://h/g', web: WEB }]])
reset()
check('another item\'s store change is ignored', [vm.runInContext("_on_global_store_change('other-id')", ctx), calls.set], [undefined, []])

// the init block: a dependency-free function over the store, the setter and _this alone
reset()
store.wiki_links = { url: 'z://h', web: WEB }
const initCtx = vm.createContext({ _this: ctx._this, _set_wiki_links: ctx._set_wiki_links })
vm.runInContext(init[1] + '\n_init()', initCtx)
check('the init block applies the store (including web) before the first render', calls.set, [{ url: 'z://h', web: WEB }])
reset()
vm.runInContext('_init()', initCtx)
check('the init block applies null without a setting', calls.set, [null])
check('the item declares its hooks (#_listen: the app dispatches a /command to listener items alone)', ['#_init', '#_welcome', '#_listen'].every(tag => item.includes(tag)), true)
check('the item text spells no macro (it declares no dependency to evaluate one)', /<</.test(item), false)
check('the item text documents the url with the placeholder, the form the vault\'s extension takes a diff view from', item.includes('`vscode-insiders://olcan.auto-open-obsidian/link/{link}`'), true)
check('the item text documents the generic web fallback form without any real repository host', [item.includes('/wiki_links web <template>'), item.includes('https://example.test/org/repo/blob/main/{path}'), /github\.com/i.test(item)], [true, true, false])

if (failures) {
  console.log(`${failures} FAILED`)
  process.exit(1)
}
console.log('all ok')
