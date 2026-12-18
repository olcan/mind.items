#!/usr/bin/env node
// plain-node table for the minimal visible text of seven installed items (key_buttons.md,
// vault.md, shortcuts.md, wiki_links.md, mind_sync.md, agent/vault.md, keys.md; the owner's rule in
// docs/mind_page_item_code.md): each item's visible text (before the first fenced block, or
// before `---` for vault.md) has at most seven lines and 900 characters and starts with the
// item's label; agent/vault.md keeps its user marker escaped; shortcuts.js documents the full
// entry form in its header comment.
// run: node external/mind.items/tests/item_texts_test.js
const fs = require('fs')
const path = require('path')

const rootDir = path.join(__dirname, '..')

let failures = 0
const check = (name, actual, expected) => {
  const ok = JSON.stringify(actual) === JSON.stringify(expected)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'not ok'} ${name}${ok ? '' : ': ' + JSON.stringify(actual) + ' != ' + JSON.stringify(expected)}`)
}

const ITEMS = [
  { file: 'key_buttons.md', label: '#key_buttons', boundary: /^```/m },
  { file: 'vault.md', label: '#vault', boundary: /^---\r?$/m },
  { file: 'shortcuts.md', label: '#shortcuts', boundary: /^```/m },
  { file: 'wiki_links.md', label: '#wiki_links', boundary: /^```/m },
  { file: 'mind_sync.md', label: '#mind_sync', boundary: /^```/m },
  { file: 'agent/vault.md', label: '#agent/vault', boundary: /^```/m },
  { file: 'keys.md', label: '#keys', boundary: /^```/m },
]

for (const { file, label, boundary } of ITEMS) {
  const raw = fs.readFileSync(path.join(rootDir, file), 'utf8')
  const match = boundary.exec(raw)
  const visible = match ? raw.slice(0, match.index) : raw
  const lines = visible.replace(/\r?\n+$/, '').split(/\r?\n/)
  const startsWithLabel = visible.startsWith(label) && (visible.length === label.length || /\s/.test(visible[label.length]))
  check(
    `${file}: visible text is <= 7 lines, <= 900 chars, and starts with ${label}`,
    [lines.length <= 7, visible.length <= 900, startsWithLabel],
    [true, true, true]
  )
}

const agentVault = fs.readFileSync(path.join(rootDir, 'agent', 'vault.md'), 'utf8')
const opener = '<'.repeat(2)
check(
  'agent/vault.md: user marker stays escaped and no unescaped macro opener appears',
  [agentVault.includes('\\' + opener + 'user>>'), (agentVault.match(new RegExp(`(?<!\\\\)${opener}`, 'g')) ?? []).length],
  [true, 0]
)

const shortcutsJs = fs.readFileSync(path.join(rootDir, 'shortcuts.js'), 'utf8')
const shortcutsHeader = shortcutsJs.match(/^(?:\/\/.*\r?\n)+/)?.[0] ?? ''
check(
  'shortcuts.js: header comment documents entry fields (keys, does, when, active, context) and contexts (window, box, editor, all)',
  [/\bkeys: '/, /\bdoes: '/, /\bwhen: '/, /\bactive: \(\)/, /\bcontext: '/, /`window`/, /`box`/, /`editor`/, /`all`/].every(re => re.test(shortcutsHeader)),
  true
)

console.log(failures ? `${failures} failure(s)` : 'all ok')
process.exit(failures ? 1 : 0)
