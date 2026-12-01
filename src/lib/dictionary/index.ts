/* Offline WordNet dictionary: lazy-loaded JSON shards + WordNet "morphy" lemmatizer. */

export type Pos = 'n' | 'v' | 'a' | 'r'
type RawSense = [string, string, string[], string[]] // pos, definition, examples, synonyms
type Shard = Record<string, RawSense[]>
type Exceptions = Record<Pos, Record<string, string[]>>

export interface Sense {
  definition: string
  examples: string[]
  synonyms: string[]
}

export interface DictEntry {
  word: string
  /** senses grouped by part of speech, most common first */
  groups: { pos: Pos; label: string; senses: Sense[] }[]
}

export const POS_LABEL: Record<Pos, string> = { n: 'noun', v: 'verb', a: 'adjective', r: 'adverb' }

const base = `${import.meta.env.BASE_URL}dict/`
const shards = new Map<string, Promise<Shard>>()
let exceptions: Promise<Exceptions> | null = null

export function shardOf(word: string) {
  const w = word.toLowerCase().replace(/[^a-z0-9]/g, '')
  if (!w) return '_'
  return w.length === 1 ? `${w}_` : w.slice(0, 2)
}

/** Thrown when a lookup needs a part of the dictionary that isn't on this device and we're offline. */
export class DictionaryOfflineError extends Error {}

function loadShard(key: string): Promise<Shard> {
  let p = shards.get(key)
  if (!p) {
    p = fetch(`${base}${key}.json`).then(
      (r) => (r.ok ? r.json() : {}), // 404 → no words with this prefix
      () => {
        shards.delete(key) // network failure: retry next time
        throw new DictionaryOfflineError('Dictionary not available offline yet')
      },
    )
    shards.set(key, p)
  }
  return p
}

// ---------- offline download ----------

const OFFLINE_KEY = 'readez-dictionary-offline'
const CACHE = 'readez-dict-v1'

export const isDictionaryDownloaded = () => localStorage.getItem(OFFLINE_KEY) === '1'

/** True when the flag is set and the cache still exists (users can clear site data). */
export async function verifyDictionaryDownload(): Promise<boolean> {
  if (!isDictionaryDownloaded() || !('caches' in window)) return false
  const ok = !!(await caches.match(`${base}exc.json`, { cacheName: CACHE }))
  if (!ok) localStorage.removeItem(OFFLINE_KEY)
  return ok
}

let downloading: Promise<boolean> | null = null
const progressListeners = new Set<(done: number, total: number) => void>()

export function onDictionaryProgress(cb: (done: number, total: number) => void) {
  progressListeners.add(cb)
  return () => void progressListeners.delete(cb)
}

/**
 * Saves every dictionary file into the app's offline cache (served by the service worker),
 * so lookups work without internet. ~26 MB on disk, ~6 MB to download compressed.
 */
export function downloadDictionary(): Promise<boolean> {
  if (isDictionaryDownloaded()) return Promise.resolve(true)
  if (!('caches' in window)) return Promise.resolve(false)
  downloading ??= (async () => {
    try {
      const index = (await (await fetch(`${base}index.json`)).json()) as { shards: string[] }
      const urls = [`${base}exc.json`, `${base}index.json`, ...index.shards.map((k) => `${base}${k}.json`)]
      const cache = await caches.open(CACHE)
      let done = 0
      const queue = [...urls]
      // a few parallel workers; skip files that are already cached
      await Promise.all(
        Array.from({ length: 6 }, async () => {
          for (let url = queue.shift(); url; url = queue.shift()) {
            if (!(await cache.match(url))) {
              const res = await fetch(url)
              if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
              await cache.put(url, res)
            }
            done++
            progressListeners.forEach((l) => l(done, urls.length))
          }
        }),
      )
      localStorage.setItem(OFFLINE_KEY, '1')
      return true
    } catch (e) {
      console.warn('Offline dictionary download incomplete', e)
      return false
    } finally {
      downloading = null
    }
  })()
  return downloading
}

function loadExceptions(): Promise<Exceptions> {
  exceptions ??= fetch(`${base}exc.json`)
    .then((r) => r.json())
    .catch(() => {
      exceptions = null // try again later (e.g. back online)
      return { n: {}, v: {}, a: {}, r: {} }
    })
  return exceptions!
}

const SUFFIXES: Record<Pos, [string, string][]> = {
  n: [['s', ''], ['ses', 's'], ['xes', 'x'], ['zes', 'z'], ['ches', 'ch'], ['shes', 'sh'], ['men', 'man'], ['ies', 'y']],
  v: [['s', ''], ['ies', 'y'], ['es', 'e'], ['es', ''], ['ed', 'e'], ['ed', ''], ['ing', 'e'], ['ing', '']],
  a: [['er', ''], ['est', ''], ['er', 'e'], ['est', 'e']],
  r: [],
}

/** Normalises a selection to a lookup key ("“Running,”" → "running"). */
export function normalizeWord(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[‘’ʼ]/g, "'")
    .replace(/[­​]/g, '')
    .trim()
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    .replace(/'s$/i, '')
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

/** Candidate base forms for a word (WordNet morphy rules + irregular exceptions). */
export async function lemmaCandidates(word: string): Promise<string[]> {
  const exc = await loadExceptions()
  const out: string[] = [word]
  for (const pos of ['n', 'v', 'a', 'r'] as Pos[]) {
    for (const b of exc[pos]?.[word] ?? []) out.push(b)
    for (const [suf, rep] of SUFFIXES[pos]) {
      if (word.endsWith(suf) && word.length > suf.length + 1) out.push(word.slice(0, -suf.length) + rep)
    }
    // doubled consonant: running → runn → run, bigger → bigg → big
    for (const suf of ['ing', 'ed', 'er', 'est']) {
      const stem = word.slice(0, -suf.length)
      if (word.endsWith(suf) && stem.length > 2 && stem.at(-1) === stem.at(-2)) out.push(stem.slice(0, -1))
    }
  }
  if (word.includes('-')) out.push(word.replace(/-/g, ' '), word.replace(/-/g, ''))
  return [...new Set(out)]
}

function toEntry(lemma: string, raw: RawSense[]): DictEntry {
  const byPos = new Map<Pos, Sense[]>()
  for (const [pos, definition, examples, synonyms] of raw) {
    const p = pos as Pos
    if (!byPos.has(p)) byPos.set(p, [])
    byPos.get(p)!.push({ definition, examples, synonyms })
  }
  return {
    word: lemma,
    groups: [...byPos.entries()].map(([pos, senses]) => ({ pos, label: POS_LABEL[pos], senses })),
  }
}

/**
 * Looks a word up offline. Returns the exact headword (if WordNet has it) followed by
 * its base form, e.g. "running" → [running, run], "geese" → [goose].
 */
export async function lookup(raw: string): Promise<DictEntry[]> {
  const word = normalizeWord(raw)
  if (!word || word.length > 60) return []
  const candidates = await lemmaCandidates(word)
  const out: DictEntry[] = []
  let offline = false
  for (const c of candidates) {
    let shard: Shard
    try {
      shard = await loadShard(shardOf(c))
    } catch (e) {
      if (e instanceof DictionaryOfflineError) {
        offline = true
        continue
      }
      throw e
    }
    const senses = shard[c]
    if (!senses?.length) continue
    if (c === word) out.push(toEntry(c, senses))
    else {
      out.push(toEntry(c, senses))
      break
    }
  }
  if (!out.length && offline) throw new DictionaryOfflineError('Dictionary not available offline yet')
  return out
}
