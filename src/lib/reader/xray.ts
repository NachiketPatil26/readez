/* "X-ray": recurring names, places and terms in a book, with where they appear. */

export interface XrayEntry {
  term: string
  count: number
  /** 0..1 positions through the book (for the distribution strip) */
  positions: number[]
}

const STOP = new Set(
  `The This That These Those There Then Than They Their Them Thus Though Through Throughout To Too Two Three Four Five
   And But Or Nor For Yet So As At By In Into On Onto Of Off Out Over Under Up Down With Without Within From Upon
   A An I It Its If Is Was Were Be Been Being Are Am Do Does Did Done Have Has Had He She We You Your Yours Our Ours Us
   His Her Hers Him My Mine Me Who Whom Whose What When Where Why How Which While Whilst Not No Yes Oh Ah Well Now Here
   All Any Each Every Some Such One Many Much More Most Other Another Very Just Only Also Even Still Again Ever Never
   Chapter Part Book Section Page Contents Introduction Preface Prologue Epilogue Appendix Index Notes Note Figure Table
   Mr Mrs Ms Miss Dr Sir Lady Lord Saint St Mount Mt Monday Tuesday Wednesday Thursday Friday Saturday Sunday
   January February March April May June July August September October November December
   After Before Because Since Until Unless Although However Therefore Perhaps Maybe Indeed Instead Meanwhile Besides
   Let Shall Should Would Could Can Will May Might Must Said Says Say Like Please Thank Thanks Good Great Little Old New
   First Second Third Last Next Once Twice Today Tomorrow Yesterday Tonight Everyone Everything Nothing Something Anyone`
    .split(/\s+/)
    .filter(Boolean),
)

/**
 * Finds capitalised terms that recur mid-sentence (so ordinary sentence-initial words are ignored).
 * `texts` are the book's sections/pages in reading order.
 */
export function computeXray(texts: string[], limit = 60): XrayEntry[] {
  const total = texts.reduce((a, t) => a + t.length, 0) || 1
  const counts = new Map<string, { count: number; positions: number[] }>()
  const lowercase = new Set<string>()
  const re = /([.!?:;"“”'‘’\n]\s*|^)?\b(\p{Lu}[\p{Ll}'’]{2,}(?:\s+(?:of\s+|de\s+|van\s+|von\s+)?\p{Lu}[\p{Ll}'’]{2,}){0,2})\b/gu
  let offset = 0
  for (const text of texts) {
    for (const m of text.matchAll(/\b\p{Ll}{3,}\b/gu)) lowercase.add(m[0])
    for (const m of text.matchAll(re)) {
      const sentenceStart = m[1] !== undefined
      let term = m[2].replace(/[’']s$/, '')
      const words = term.split(/\s+/)
      if (STOP.has(words[0])) {
        if (words.length === 1) continue
        term = words.slice(1).join(' ')
      }
      if (sentenceStart && words.length === 1) continue
      const e = counts.get(term) ?? { count: 0, positions: [] }
      e.count++
      if (e.positions.length < 400) e.positions.push((offset + (m.index ?? 0)) / total)
      counts.set(term, e)
    }
    offset += text.length
  }
  return [...counts.entries()]
    .filter(([term, e]) => e.count >= 3 && !STOP.has(term) && !(term.split(' ').length === 1 && lowercase.has(term.toLowerCase())))
    .map(([term, e]) => ({ term, count: e.count, positions: e.positions }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
}
