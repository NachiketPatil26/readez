/* DOM helpers shared by the reflowable engine: CSS scoping and text-offset math. */

/** Split a selector list on top-level commas. */
function splitSelectors(sel: string): string[] {
  const out: string[] = []
  let depth = 0
  let cur = ''
  for (const ch of sel) {
    if (ch === '(' || ch === '[') depth++
    else if (ch === ')' || ch === ']') depth--
    if (ch === ',' && depth === 0) {
      out.push(cur)
      cur = ''
    } else cur += ch
  }
  out.push(cur)
  return out.map((s) => s.trim()).filter(Boolean)
}

function scopeSelector(sel: string, scope: string): string {
  let s = sel.replace(/^(:root|html)(?=$|[\s>+~.#[:])/i, '').trim()
  s = s.replace(/^>\s*/, '')
  if (/^body(?=$|[\s>+~.#[:])/i.test(s)) return scope + s.slice(4)
  if (!s) return scope
  return `${scope} ${s}`
}

const GROUPING = ['@media', '@supports', '@layer', '@container', '@document']

function rulesToText(rules: CSSRuleList, scope: string): string {
  const out: string[] = []
  for (const rule of Array.from(rules)) {
    if (rule instanceof CSSStyleRule) {
      const selector = splitSelectors(rule.selectorText)
        .map((s) => scopeSelector(s, scope))
        .join(', ')
      // drop layout-breaking declarations that fight our pagination
      const style = rule.style
      for (const prop of ['position', 'column-count', 'columns', 'column-width', 'height']) {
        const v = style.getPropertyValue(prop)
        if (prop === 'position' && v !== 'fixed') continue
        if (prop === 'height' && !/vh|%/.test(v)) continue
        if (v) style.removeProperty(prop)
      }
      out.push(`${selector} { ${style.cssText} }`)
    } else if ('cssRules' in rule && GROUPING.some((g) => rule.cssText.startsWith(g))) {
      const head = rule.cssText.slice(0, rule.cssText.indexOf('{'))
      out.push(`${head} { ${rulesToText((rule as CSSGroupingRule).cssRules, scope)} }`)
    } else if (rule instanceof CSSFontFaceRule || rule instanceof CSSKeyframesRule) {
      out.push(rule.cssText)
    }
    // @import / @page / @namespace dropped (namespaces are prepended separately)
  }
  return out.join('\n')
}

/** Rewrites publisher CSS so it only applies inside `scope` (e.g. ".bk-s3"). */
export function scopeCss(cssText: string, scope: string): string {
  const namespaces = cssText.match(/@namespace[^;]+;/g) ?? []
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(cssText.replace(/@import[^;]+;/g, ''))
    return namespaces.join('\n') + '\n' + rulesToText(sheet.cssRules, scope)
  } catch {
    return ''
  }
}

export interface TextIndex {
  nodes: Text[]
  starts: number[]
  total: number
}

export function buildTextIndex(root: Node): TextIndex {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  const starts: number[] = []
  let total = 0
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n as Text
    nodes.push(t)
    starts.push(total)
    total += t.data.length
  }
  return { nodes, starts, total }
}

/** Index of the text node containing character `offset`. */
export function nodeAt(index: TextIndex, offset: number): number {
  let lo = 0
  let hi = index.nodes.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (index.starts[mid] <= offset) lo = mid
    else hi = mid - 1
  }
  return lo
}

/** Character offset of a DOM point relative to `root`. */
export function pointToOffset(root: Node, node: Node, offset: number): number {
  const r = document.createRange()
  r.setStart(root, 0)
  try {
    r.setEnd(node, offset)
  } catch {
    return 0
  }
  return r.toString().length
}

/** Wraps [start, end) (character offsets under root) in elements produced by `make`. */
export function wrapRange(root: Node, start: number, end: number, make: () => HTMLElement): HTMLElement[] {
  const idx = buildTextIndex(root)
  const made: HTMLElement[] = []
  if (!idx.nodes.length || end <= start) return made
  let i = nodeAt(idx, start)
  for (; i < idx.nodes.length && idx.starts[i] < end; i++) {
    const node = idx.nodes[i]
    const nStart = idx.starts[i]
    const a = Math.max(0, start - nStart)
    const b = Math.min(node.data.length, end - nStart)
    if (b <= a) continue
    // skip whitespace-only bits between block elements
    if (!node.data.slice(a, b).trim() && node.parentElement && /^(body|div|section|ul|ol|table|tbody|tr)$/i.test(node.parentElement.localName)) continue
    let target = node
    if (a > 0) target = target.splitText(a)
    if (b - a < target.data.length) target.splitText(b - a)
    const el = make()
    target.parentNode!.insertBefore(el, target)
    el.appendChild(target)
    made.push(el)
  }
  return made
}

export function unwrap(el: Element) {
  const parent = el.parentNode
  if (!parent) return
  while (el.firstChild) parent.insertBefore(el.firstChild, el)
  parent.removeChild(el)
}

export const waitForImages = (root: ParentNode, timeout = 2500) =>
  Promise.race([
    Promise.all(
      Array.from(root.querySelectorAll('img')).map((img) =>
        img.complete ? null : img.decode().catch(() => null),
      ),
    ),
    new Promise((r) => setTimeout(r, timeout)),
  ])
