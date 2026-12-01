#!/usr/bin/env node
// Converts the Princeton WordNet 3.1 database files into small JSON shards
// that the app loads on demand (fully offline).
//
// Usage:  node scripts/build-dictionary.mjs <path-to-wordnet-dict-dir>
// Get the data from https://wordnetcode.princeton.edu/wn3.1.dict.tar.gz
//
// Output: public/dict/<shard>.json  — { lemma: [[pos, definition, examples[], synonyms[]], ...] }
//         public/dict/exc.json      — irregular inflections { pos: { form: [base, ...] } }

import fs from 'node:fs'
import path from 'node:path'

const src = process.argv[2]
if (!src || !fs.existsSync(path.join(src, 'data.noun'))) {
  console.error('Usage: node scripts/build-dictionary.mjs <wordnet dict dir>')
  process.exit(1)
}
const out = path.resolve('public/dict')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })

const POS_FILES = { n: 'noun', v: 'verb', a: 'adj', r: 'adv' }

/** offset -> { words, gloss, examples } for each pos */
const synsets = {}
for (const [pos, name] of Object.entries(POS_FILES)) {
  const map = new Map()
  const lines = fs.readFileSync(path.join(src, `data.${name}`), 'utf8').split('\n')
  for (const line of lines) {
    if (!line || line.startsWith('  ')) continue // license header lines start with two spaces
    const bar = line.indexOf(' | ')
    const head = line.slice(0, bar === -1 ? undefined : bar).split(' ')
    const glossRaw = bar === -1 ? '' : line.slice(bar + 3).trim()
    const offset = head[0]
    const wCnt = parseInt(head[3], 16)
    const words = []
    for (let i = 0; i < wCnt; i++) {
      words.push(head[4 + i * 2].replace(/\(.*\)$/, '').replace(/_/g, ' '))
    }
    // gloss = definition; "example"; "example"
    const parts = glossRaw.split(/;\s*(?=")/)
    const definition = parts[0].replace(/;\s*$/, '').trim()
    const examples = parts
      .slice(1)
      .map((p) => p.trim().replace(/^"|"$/g, '').replace(/";?$/, '').trim())
      .filter(Boolean)
    map.set(offset, { words, definition, examples })
  }
  synsets[pos] = map
}

/** lemma -> entries */
const dict = new Map()
for (const [pos, name] of Object.entries(POS_FILES)) {
  const lines = fs.readFileSync(path.join(src, `index.${name}`), 'utf8').split('\n')
  for (const line of lines) {
    if (!line || line.startsWith('  ')) continue
    const f = line.trim().split(' ')
    const lemma = f[0].replace(/_/g, ' ')
    const synsetCnt = parseInt(f[2], 10)
    const pCnt = parseInt(f[3], 10)
    const offsets = f.slice(4 + pCnt + 2, 4 + pCnt + 2 + synsetCnt)
    const entries = dict.get(lemma) ?? []
    for (const off of offsets) {
      const s = synsets[pos].get(off)
      if (!s) continue
      const syns = s.words.filter((w) => w.toLowerCase() !== lemma).slice(0, 6)
      entries.push([pos, s.definition, s.examples, syns])
    }
    if (entries.length) dict.set(lemma, entries)
  }
}

export const shardOf = (word) => {
  const w = word.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!w) return '_'
  return w.length === 1 ? w + '_' : w.slice(0, 2)
}

const shards = new Map()
for (const [lemma, entries] of dict) {
  const key = shardOf(lemma)
  if (!shards.has(key)) shards.set(key, {})
  shards.get(key)[lemma] = entries
}
let total = 0
for (const [key, obj] of shards) {
  const json = JSON.stringify(obj)
  total += json.length
  fs.writeFileSync(path.join(out, `${key}.json`), json)
}

// Irregular forms (geese -> goose, ran -> run, better -> good)
const exc = {}
for (const [pos, name] of Object.entries(POS_FILES)) {
  exc[pos] = {}
  const lines = fs.readFileSync(path.join(src, `${name}.exc`), 'utf8').split('\n')
  for (const line of lines) {
    const [form, ...bases] = line.trim().split(' ')
    if (form && bases.length) exc[pos][form.replace(/_/g, ' ')] = bases.map((b) => b.replace(/_/g, ' '))
  }
}
fs.writeFileSync(path.join(out, 'exc.json'), JSON.stringify(exc))
// shard list, used to download the whole dictionary for offline use
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify({ version: 1, shards: [...shards.keys()].sort() }))
fs.copyFileSync(new URL('../vendor/WORDNET_LICENSE', import.meta.url), path.join(out, 'LICENSE'))

console.log(`lemmas: ${dict.size}, shards: ${shards.size}, size: ${(total / 1e6).toFixed(1)} MB`)
