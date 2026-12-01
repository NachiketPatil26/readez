import type { Annotation, Locator } from '@/lib/db'
import type { ReflowBook } from '@/lib/formats/types'
import {
  buildTextIndex,
  nodeAt,
  pointToOffset,
  scopeCss,
  type TextIndex,
  unwrap,
  waitForImages,
  wrapRange,
} from './dom'
import { type PageBox, type PagedEngine, type PageRef, type PageSide, pageInsets } from './engine'

export interface Typography {
  fontStack: string | null // null = publisher font
  fontSize: number
  fontWeight: number
  lineHeight: number
  letterSpacing: number
  wordSpacing: number
  paragraphSpacing: number | null
  paragraphIndent: number | null
  justify: boolean
  hyphenate: boolean
  margin: number
  overridePublisher: boolean
  bionic: boolean
}

/** Bold the first part of every word ("bionic reading"). Text content is unchanged, so offsets stay valid. */
function applyBionic(root: HTMLElement) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) =>
      n.parentElement?.closest('pre, code, script, style, b.bionic, svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
  })
  const nodes: Text[] = []
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text)
  const word = /\p{L}[\p{L}\p{M}'’]*/gu
  for (const node of nodes) {
    const text = node.data
    if (!/\p{L}{2}/u.test(text)) continue
    const frag = document.createDocumentFragment()
    let last = 0
    for (const m of text.matchAll(word)) {
      const w = m[0]
      if (w.length < 2) continue
      const cut = w.length <= 3 ? 1 : Math.ceil(w.length * 0.45)
      if (m.index! > last) frag.append(text.slice(last, m.index))
      const b = document.createElement('b')
      b.className = 'bionic'
      b.textContent = w.slice(0, cut)
      frag.append(b, w.slice(cut))
      last = m.index! + w.length
    }
    if (last < text.length) frag.append(text.slice(last))
    node.replaceWith(frag)
  }
}

interface Prepared {
  template: HTMLElement
  doc: Document
  style: HTMLStyleElement
}

interface Layout {
  pages: number
  host: HTMLElement
  cols: HTMLElement
  content: HTMLElement
  stride: number
  text: TextIndex
  /** cached first character offset of each page */
  starts: (number | undefined)[]
}

/**
 * Clones only the part of `root` between character offsets [start, end) — one page's worth of
 * content — and patches the cut edges so it lays out exactly like that page did inside the full
 * multi-column chapter. Keeps page DOMs tiny, which makes page-curl animation cheap.
 */
function slicePage(root: HTMLElement, idx: TextIndex, start: number, end: number, justify: boolean): DocumentFragment | null {
  if (!idx.nodes.length || end <= start) return null
  const at = (offset: number, isEnd: boolean): [Node, number] => {
    const clamped = Math.max(0, Math.min(idx.total, offset))
    let i = nodeAt(idx, clamped)
    // an end exactly at a node boundary belongs to the previous node
    if (isEnd && i > 0 && idx.starts[i] === clamped) i--
    return [idx.nodes[i], clamped - idx.starts[i]]
  }
  const range = document.createRange()
  const [sn, so] = at(start, false)
  const [en, eo] = at(end, true)
  range.setStart(sn, Math.min(so, (sn as Text).length))
  range.setEnd(en, Math.min(eo, (en as Text).length))
  // ancestors cut at the top (page starts mid-block) and at the bottom (page ends mid-block)
  const cutTop = new Set<Element>()
  const cutBottom = new Set<Element>()
  // an ancestor only counts as "cut" if real text of it lies outside this page
  const textBetween = (fromNode: Node, fromOff: number, toNode: Node, toOff: number) => {
    const r = document.createRange()
    r.setStart(fromNode, fromOff)
    r.setEnd(toNode, toOff)
    return r.toString().trim().length > 0
  }
  for (let a = sn.parentElement; a && a !== root; a = a.parentElement)
    if (range.comparePoint(a, 0) < 0 && textBetween(a, 0, range.startContainer, range.startOffset)) cutTop.add(a)
  for (let a = en.parentElement; a && a !== root; a = a.parentElement)
    if (range.comparePoint(a, a.childNodes.length) > 0 && textBetween(range.endContainer, range.endOffset, a, a.childNodes.length)) cutBottom.add(a)
  const frag = range.cloneContents()
  // walk the first-edge / last-edge chains of the clone in step with the original ancestors
  const topChain = [...cutTop].reverse()
  let el: Element | null = frag.firstElementChild
  for (let d = 0; el; d++) {
    const s = (el as HTMLElement).style
    if (s) {
      s.setProperty('margin-top', '0', 'important')
      if (d < topChain.length) {
        s.setProperty('padding-top', '0', 'important')
        s.setProperty('text-indent', '0', 'important')
        s.setProperty('border-top-width', '0', 'important')
      }
    }
    // keep following the first child while it is still the cut chain or the top block
    const next: Element | null = el.firstElementChild
    if (!next || (el.firstChild && el.firstChild.nodeType === Node.TEXT_NODE && el.firstChild.textContent!.trim())) break
    el = next
  }
  const bottomChain = [...cutBottom].reverse()
  // only the paragraph the page actually breaks inside gets a justified last line
  // (text-align-last inherits, so never set it on containers)
  const splitBlock = en.parentElement?.closest('p, li, dd, dt, blockquote, h1, h2, h3, h4, h5, h6, figcaption, td')
  const justifyLast = justify && !!splitBlock && cutBottom.has(splitBlock)
  el = frag.lastElementChild
  for (let d = 0; el && d < bottomChain.length; d++) {
    const s = (el as HTMLElement).style
    if (s) {
      s.setProperty('margin-bottom', '0', 'important')
      s.setProperty('padding-bottom', '0', 'important')
      if (justifyLast && bottomChain[d] === splitBlock) s.setProperty('text-align-last', 'justify', 'important')
    }
    el = el.lastElementChild
  }
  return frag
}

export interface ChapterMark {
  section: number
  offset: number
  label: string
  depth: number
}

/** Global stylesheet that restores book typography under Tailwind's preflight reset. */
const BASE_CSS = `
@layer book-base {
  .bk-content { display: block; word-wrap: break-word; overflow-wrap: break-word; orphans: 2; widows: 2; }
  .bk-content :is(h1,h2,h3,h4,h5,h6) { font-weight: bold; line-height: 1.25; margin: 1em 0 .5em; break-after: avoid; text-align: start; }
  .bk-content h1 { font-size: 1.75em; margin-top: .67em; }
  .bk-content h2 { font-size: 1.45em; }
  .bk-content h3 { font-size: 1.2em; }
  .bk-content h4 { font-size: 1.05em; }
  .bk-content p { margin: 0 0 .85em; }
  .bk-content :is(ul,ol) { margin: .8em 0; padding-inline-start: 1.6em; }
  .bk-content ul { list-style: disc; }
  .bk-content ol { list-style: decimal; }
  .bk-content blockquote { margin: 1em 1.2em; font-style: italic; }
  .bk-content pre, .bk-content code { font-family: ui-monospace, Menlo, monospace; font-size: .88em; }
  .bk-content pre { white-space: pre-wrap; margin: 1em 0; }
  .bk-content hr { border: 0; border-top: 1px solid currentColor; opacity: .25; margin: 1.5em 15%; }
  .bk-content a { color: inherit; text-decoration: underline; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); }
  .bk-content em, .bk-content i { font-style: italic; }
  .bk-content strong, .bk-content b { font-weight: bold; }
  .bk-content sup { vertical-align: super; font-size: .75em; }
  .bk-content sub { vertical-align: sub; font-size: .75em; }
  .bk-content table { border-collapse: collapse; margin: 1em 0; }
  .bk-content td, .bk-content th { border: 1px solid color-mix(in srgb, currentColor 25%, transparent); padding: .25em .5em; }
  .bk-content img, .bk-content svg, .bk-content video { display: inline-block; }
}
`

let baseInjected = false
function injectBase() {
  if (baseInjected) return
  baseInjected = true
  const s = document.createElement('style')
  s.dataset.folio = 'book-base'
  s.textContent = BASE_CSS
  document.head.appendChild(s)
}

let engineSeq = 0

export class ReflowEngine implements PagedEngine {
  readonly kind = 'reflow' as const
  readonly book: ReflowBook
  private id = ++engineSeq
  private box: PageBox = { width: 600, height: 800 }
  private typo!: Typography
  private prepared = new Map<number, Promise<Prepared>>()
  private ready = new Map<number, Prepared>()
  private layouts = new Map<number, Promise<Layout>>()
  private done = new Map<number, Layout>()
  private themeStyle: HTMLStyleElement
  private measureRoot: HTMLElement
  private annotations: Annotation[] = []
  private annotationVersion = 0
  private tplIndex = new Map<number, TextIndex & { root: HTMLElement; version: number }>()
  private totalSize: number
  private sizesBefore: number[]
  chapters: ChapterMark[] = []

  constructor(book: ReflowBook) {
    this.book = book
    injectBase()
    this.themeStyle = document.createElement('style')
    this.themeStyle.dataset.folio = `engine-${this.id}`
    document.head.appendChild(this.themeStyle)
    this.measureRoot = document.createElement('div')
    this.measureRoot.setAttribute('aria-hidden', 'true')
    Object.assign(this.measureRoot.style, {
      position: 'fixed',
      left: '-200000px',
      top: '0',
      visibility: 'hidden',
      pointerEvents: 'none',
      contain: 'layout style',
    })
    document.body.appendChild(this.measureRoot)
    const sizes = book.sections.map((s) => Math.max(1, s.size || 1))
    this.totalSize = sizes.reduce((a, b) => a + b, 0)
    let acc = 0
    this.sizesBefore = sizes.map((s) => ((acc += s), acc - s))
  }

  get sectionCount() {
    return this.book.sections.length
  }

  get fixedLayout() {
    return this.book.fixedLayout
  }

  /** Builds chapter marks from the TOC (section index + char offset of the anchor). */
  async indexToc() {
    const marks: ChapterMark[] = []
    const walk = async (items: ReflowBook['toc'], depth: number) => {
      for (const item of items) {
        const target = await this.book.resolve(item.href)
        if (target) {
          let offset = 0
          if (target.anchor && depth < 2) offset = await this.anchorOffset(target.index, target.anchor).catch(() => 0)
          marks.push({ section: target.index, offset, label: item.label, depth })
        }
        if (item.subitems && depth < 2) await walk(item.subitems, depth + 1)
      }
    }
    await walk(this.book.toc, 0)
    marks.sort((a, b) => a.section - b.section || a.offset - b.offset)
    this.chapters = marks
  }

  async anchorOffset(section: number, anchor: (doc: Document) => Element | null | number): Promise<number> {
    const prep = await this.prepare(section)
    const el = anchor(prep.doc)
    if (!el || typeof el === 'number') return 0
    const r = prep.doc.createRange()
    r.setStart(prep.doc.body, 0)
    r.setEndBefore(el)
    return r.toString().length
  }

  /** Text of the element a link points to (for footnote / link previews). */
  async anchorPreview(section: number, anchor?: (doc: Document) => Element | null | number): Promise<{ text: string; note: boolean } | null> {
    const prep = await this.prepare(section)
    let el: Element | null = null
    if (anchor) {
      const r = anchor(prep.doc)
      if (r && typeof r !== 'number') el = r
    }
    if (!el) {
      const first = prep.doc.body?.textContent?.trim() ?? ''
      return first ? { text: first.slice(0, 600), note: false } : null
    }
    const note = el.closest('aside, [epub\\:type~="footnote"], [epub\\:type~="endnote"], [role~="doc-footnote"], [role~="doc-endnote"], li')
    let block: Element = note ?? el
    // anchors are often empty spans: climb to something with text
    while ((block.textContent ?? '').trim().length < 24 && block.parentElement && block.parentElement !== prep.doc.body) block = block.parentElement
    let text = (block.textContent ?? '').replace(/\s+/g, ' ').trim()
    if (!note && text.length < 200) {
      const next = block.nextElementSibling?.textContent?.replace(/\s+/g, ' ').trim()
      if (next) text = `${text} ${next}`
    }
    return text ? { text: text.length > 700 ? `${text.slice(0, 700)}…` : text, note: !!note } : null
  }

  configure(box: PageBox, typo: Typography) {
    const changed =
      box.width !== this.box.width ||
      box.height !== this.box.height ||
      JSON.stringify(typo) !== JSON.stringify(this.typo)
    if (changed) this.box = box
    if (this.typo && this.typo.bionic !== typo.bionic) this.resetPrepared()
    this.typo = typo
    const scope = `.bk-e${this.id}`
    const font = typo.fontStack
      ? `${scope} .bk-content, ${scope} .bk-content :is(p,div,span,li,blockquote,td,th,dd,dt,a,em,i,strong,b,h1,h2,h3,h4,h5,h6,section,article) { font-family: ${typo.fontStack} !important; }`
      : ''
    const insets = pageInsets(box, typo.margin)
    const innerH = box.height - insets.top - insets.bottom
    const t = typo
    const textBlocks = ':is(p, li, dd, dt, blockquote, div, span, td, th, a, em, i, strong, b, small, cite, q, figcaption)'
    const ovr = t.overridePublisher ? ' !important' : ''
    this.themeStyle.textContent = `
      ${scope} .bk-content {
        font-size: ${t.fontSize}px !important;
        font-weight: ${t.fontWeight};
        line-height: ${t.lineHeight} !important;
        letter-spacing: ${t.letterSpacing}em;
        word-spacing: ${t.wordSpacing}em;
        color: var(--ink);
        margin: 0 !important; padding: 0 !important; border: 0 !important;
        background: transparent !important;
        width: auto !important; max-width: none !important; height: auto !important;
        hyphens: ${t.hyphenate ? 'auto' : 'manual'}; -webkit-hyphens: ${t.hyphenate ? 'auto' : 'manual'};
      }
      ${t.overridePublisher ? `${scope} .bk-content * { color: inherit !important; background-color: transparent !important; border-color: color-mix(in srgb, currentColor 30%, transparent) !important; }` : ''}
      ${t.letterSpacing || t.wordSpacing ? `${scope} .bk-content ${textBlocks} { letter-spacing: ${t.letterSpacing}em !important; word-spacing: ${t.wordSpacing}em !important; }` : ''}
      ${t.fontWeight !== 400 ? `${scope} .bk-content :is(p, li, dd, blockquote, div, span, td) { font-weight: ${t.fontWeight}${ovr}; }` : ''}
      ${scope} .bk-content :is(p, li, dd, blockquote) {
        line-height: ${t.lineHeight} !important;
        ${t.justify ? 'text-align: justify;' : 'text-align: start;'}
        hyphens: ${t.hyphenate ? 'auto' : 'manual'} !important; -webkit-hyphens: ${t.hyphenate ? 'auto' : 'manual'} !important;
      }
      ${t.paragraphSpacing !== null ? `${scope} .bk-content p { margin-top: 0 !important; margin-bottom: ${t.paragraphSpacing}em !important; }` : ''}
      ${t.paragraphIndent !== null ? `${scope} .bk-content p { text-indent: ${t.paragraphIndent}em !important; } ${scope} .bk-content :is(h1,h2,h3,h4,h5,h6,hr,blockquote) + p, ${scope} .bk-content p:first-child { text-indent: 0 !important; }` : ''}
      ${scope} .bk-content :is(img, svg, video, image) { max-width: 100% !important; max-height: ${innerH - 8}px !important; object-fit: contain; break-inside: avoid; height: auto; }
      ${scope} .bk-content :is(figure, table, pre) { break-inside: avoid; }
      ${scope} .bk-content :is(div, section, body) { max-width: 100% !important; }
      ${font}
    `
    if (changed) this.invalidateLayouts()
  }

  private resetPrepared() {
    this.invalidateLayouts()
    for (const p of this.ready.values()) p.style.remove()
    this.ready.clear()
    this.prepared.clear()
  }

  private invalidateLayouts() {
    for (const l of this.done.values()) l.host.remove()
    this.layouts.clear()
    this.done.clear()
  }

  private prepare(i: number): Promise<Prepared> {
    let p = this.prepared.get(i)
    if (!p) {
      p = (async () => {
        const { doc, css } = await this.book.sections[i].load()
        const sectionScope = `.bk-s${this.id}-${i}`
        const style = document.createElement('style')
        style.dataset.folio = `section-${this.id}-${i}`
        style.textContent = css.map((c) => scopeCss(c, sectionScope)).join('\n')
        document.head.appendChild(style)
        const body = doc.body ?? doc.documentElement
        const template = document.createElement('div')
        template.className = `bk-content bk-s${this.id}-${i} ${body.getAttribute('class') ?? ''}`.trim()
        const lang = doc.documentElement.getAttribute('lang') ?? doc.documentElement.getAttribute('xml:lang')
        if (lang) template.lang = lang
        if (doc.documentElement.getAttribute('dir') || body.getAttribute('dir'))
          template.dir = (doc.documentElement.getAttribute('dir') ?? body.getAttribute('dir'))!
        for (const child of Array.from(body.childNodes)) template.appendChild(document.importNode(child, true))
        template.querySelectorAll('script, noscript, iframe, object, embed, link, meta, title').forEach((e) => e.remove())
        // the loader resolves src/href to blob: URLs but not srcset, which would otherwise win
        template.querySelectorAll('[srcset]').forEach((e) => e.removeAttribute('srcset'))
        template.querySelectorAll('picture > source').forEach((e) => e.remove())
        if (this.typo?.bionic) applyBionic(template)
        const prep = { template, doc, style }
        this.ready.set(i, prep)
        this.applyAnnotations(i)
        return prep
      })()
      this.prepared.set(i, p)
    }
    return p
  }

  layoutSection(i: number): Promise<number> {
    return this.layout(i).then((l) => l.pages)
  }

  pageCount(i: number) {
    return this.done.get(i)?.pages
  }

  private layout(i: number): Promise<Layout> {
    let p = this.layouts.get(i)
    if (!p) {
      const box = this.box
      p = (async () => {
        const prep = await this.prepare(i)
        const fixed = this.book.sections[i].fixed
        const host = document.createElement('div')
        host.className = `bk-e${this.id}`
        const insets = pageInsets(box, this.typo.margin)
        const innerW = box.width - insets.left - insets.right
        const innerH = box.height - insets.top - insets.bottom
        const gap = insets.left + insets.right
        Object.assign(host.style, { width: `${innerW}px`, height: `${innerH}px`, overflow: 'hidden', position: 'absolute' })
        const cols = document.createElement('div')
        cols.className = 'page-columns'
        Object.assign(cols.style, {
          width: `${innerW}px`,
          height: `${innerH}px`,
          columnWidth: `${innerW}px`,
          columnGap: `${gap}px`,
          columnFill: 'auto',
        })
        const content = prep.template.cloneNode(true) as HTMLElement
        cols.appendChild(content)
        host.appendChild(cols)
        this.measureRoot.appendChild(host)
        await waitForImages(content)
        await document.fonts?.ready
        const stride = innerW + gap
        const pages = fixed ? 1 : Math.max(1, Math.round((cols.scrollWidth + gap) / stride))
        const layout: Layout = { pages, host, cols, content, stride, text: buildTextIndex(content), starts: [] }
        if (this.box !== box) {
          host.remove()
          throw new Error('stale layout')
        }
        this.done.set(i, layout)
        return layout
      })()
      this.layouts.set(i, p)
      p.catch(() => this.layouts.delete(i))
    }
    return p
  }

  /** Page index inside section `i` that shows character `offset`. */
  private pageOfOffset(l: Layout, offset: number): number {
    if (l.pages <= 1 || !l.text.nodes.length) return 0
    const ni = nodeAt(l.text, Math.min(offset, l.text.total - 1))
    const node = l.text.nodes[ni]
    const local = Math.max(0, Math.min(node.data.length - 1, offset - l.text.starts[ni]))
    const r = document.createRange()
    r.setStart(node, local)
    r.setEnd(node, Math.min(node.data.length, local + 1))
    const rect = r.getClientRects()[0] ?? r.getBoundingClientRect()
    const base = l.cols.getBoundingClientRect().left
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      const el = node.parentElement?.getBoundingClientRect()
      if (!el) return 0
      return Math.max(0, Math.min(l.pages - 1, Math.floor((el.left - base + 1) / l.stride)))
    }
    return Math.max(0, Math.min(l.pages - 1, Math.floor((rect.left - base + 1) / l.stride)))
  }

  /** First character offset shown on `page`. */
  private offsetOfPage(l: Layout, page: number): number {
    if (page <= 0 || !l.text.nodes.length) return 0
    if (page >= l.pages) return l.text.total
    const cached = l.starts[page]
    if (cached !== undefined) return cached
    const v = this.searchOffsetOfPage(l, page)
    l.starts[page] = v
    return v
  }

  private searchOffsetOfPage(l: Layout, page: number): number {
    let lo = 0
    let hi = l.text.total - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.pageOfOffset(l, mid) >= page) hi = mid
      else lo = mid + 1
    }
    return lo
  }

  fillPage(el: HTMLElement, ref: PageRef, side: PageSide) {
    const box = this.box
    el.classList.add('reader-page', `bk-e${this.id}`)
    el.classList.toggle('is-left', side === 'left')
    el.classList.toggle('is-right', side === 'right')
    el.innerHTML = ''
    el.style.width = `${box.width}px`
    el.style.height = `${box.height}px`
    if (ref.blank) return
    const l = this.done.get(ref.section)
    const prep = this.ready.get(ref.section)
    if (!l || !prep) return
    const insets = pageInsets(box, this.typo.margin)
    const fixed = this.book.sections[ref.section].fixed

    if (fixed) {
      const scale = Math.min(box.width / fixed.width, box.height / fixed.height)
      const vp = document.createElement('div')
      vp.className = 'page-viewport'
      Object.assign(vp.style, { inset: '0' })
      const stage = document.createElement('div')
      Object.assign(stage.style, {
        position: 'absolute',
        width: `${fixed.width}px`,
        height: `${fixed.height}px`,
        left: `${(box.width - fixed.width * scale) / 2}px`,
        top: `${(box.height - fixed.height * scale) / 2}px`,
        transform: `scale(${scale})`,
        transformOrigin: '0 0',
      })
      const content = prep.template.cloneNode(true) as HTMLElement
      content.style.cssText = 'font-size: inherit !important; line-height: normal !important;'
      stage.appendChild(content)
      vp.appendChild(stage)
      el.appendChild(vp)
      el.dataset.section = String(ref.section)
      return
    }

    const head = document.createElement('div')
    head.className = 'page-head'
    head.style.top = `${Math.round(insets.top / 2 - 6)}px`
    head.style.padding = `0 ${insets.left}px`
    head.textContent = side === 'left' ? this.book.title : this.chapterTitle(ref.section, ref.page)
    const foot = document.createElement('div')
    foot.className = 'page-foot'
    foot.style.bottom = `${Math.round(insets.bottom / 2 - 6)}px`
    foot.textContent = `${Math.max(1, Math.round(this.percentOf(ref) * 100))}%`

    const vp = document.createElement('div')
    vp.className = 'page-viewport'
    Object.assign(vp.style, {
      top: `${insets.top}px`,
      left: `${insets.left}px`,
      width: `${l.stride - insets.left - insets.right}px`,
      height: `${box.height - insets.top - insets.bottom}px`,
    })
    const cols = l.cols.cloneNode(false) as HTMLElement
    let content: HTMLElement | null = null
    try {
      // light page: only this page's slice of the chapter
      const start = this.offsetOfPage(l, ref.page)
      const end = this.offsetOfPage(l, ref.page + 1)
      const idx = this.templateIndex(ref.section, prep)
      const frag = slicePage(prep.template, idx, start, end, this.typo.justify)
      if (frag) {
        content = prep.template.cloneNode(false) as HTMLElement
        content.appendChild(frag)
        content.dataset.offset = String(start)
      }
    } catch (e) {
      console.warn('page slice failed; using full chapter', e)
    }
    if (content) cols.style.transform = 'none'
    else {
      content = prep.template.cloneNode(true) as HTMLElement
      content.dataset.offset = '0'
      cols.style.transform = `translateX(${-ref.page * l.stride}px)`
    }
    cols.appendChild(content)
    vp.appendChild(cols)
    el.append(head, vp, foot)
    el.dataset.section = String(ref.section)
    el.dataset.page = String(ref.page)
  }

  /** Content root of a filled page element (for selection → offsets). */
  static contentRoot(pageEl: Element): HTMLElement | null {
    return pageEl.querySelector('.bk-content')
  }

  /** Character offset (within the section) of a DOM point inside a filled page. */
  static offsetInPage(pageEl: Element, node: Node, offset: number): number | null {
    const root = ReflowEngine.contentRoot(pageEl)
    if (!root) return null
    return Number(root.dataset.offset ?? 0) + pointToOffset(root, node, offset)
  }

  /** Text index of the section template (template text changes when highlights are re-applied). */
  private templateIndex(section: number, prep: Prepared): TextIndex {
    let idx = this.tplIndex.get(section)
    if (!idx || idx.root !== prep.template || idx.version !== this.annotationVersion) {
      idx = { ...buildTextIndex(prep.template), root: prep.template, version: this.annotationVersion }
      this.tplIndex.set(section, idx)
    }
    return idx
  }

  percentOf(ref: PageRef): number {
    const pages = this.done.get(ref.section)?.pages ?? 1
    const s = this.book.sections[ref.section]
    const size = Math.max(1, s?.size || 1)
    return Math.min(1, (this.sizesBefore[ref.section] + (size * (ref.page + 1)) / pages) / this.totalSize)
  }

  locatorOf(ref: PageRef): Locator {
    const l = this.done.get(ref.section)
    return { kind: 'reflow', section: ref.section, offset: l ? this.offsetOfPage(l, ref.page) : 0 }
  }

  async pageOf(loc: Locator): Promise<PageRef> {
    if (loc.kind !== 'reflow') return { section: 0, page: 0 }
    const section = Math.max(0, Math.min(this.sectionCount - 1, loc.section))
    const l = await this.layout(section)
    return { section, page: this.pageOfOffset(l, loc.offset) }
  }

  /** Locator for a percentage (0..1) through the book, used by the scrubber. */
  async pageAtPercent(pct: number): Promise<PageRef> {
    const target = pct * this.totalSize
    let section = this.sizesBefore.findIndex((b, i) => target < b + Math.max(1, this.book.sections[i].size || 1))
    if (section < 0) section = this.sectionCount - 1
    const pages = await this.layoutSection(section)
    const size = Math.max(1, this.book.sections[section].size || 1)
    const frac = (target - this.sizesBefore[section]) / size
    return { section, page: Math.max(0, Math.min(pages - 1, Math.floor(frac * pages))) }
  }

  chapterTitle(section: number, page = 0): string {
    const l = this.done.get(section)
    const offset = l && page > 0 ? this.offsetOfPage(l, page) : 0
    let label = ''
    for (const c of this.chapters) {
      if (c.section < section || (c.section === section && c.offset <= offset)) label = c.label
      else break
    }
    return label || this.book.title
  }

  /** Text snippet starting at a page (for bookmark labels). */
  snippetOf(ref: PageRef, len = 120): string {
    const l = this.done.get(ref.section)
    if (!l) return ''
    const start = this.offsetOfPage(l, ref.page)
    const idx = l.text
    let out = ''
    for (let i = nodeAt(idx, start); i < idx.nodes.length && out.length < len * 2; i++) {
      const n = idx.nodes[i]
      out += n.data.slice(Math.max(0, start - idx.starts[i]))
    }
    return out.replace(/\s+/g, ' ').trim().slice(0, len)
  }

  /** Full plain text of a section (for search). */
  async sectionText(i: number): Promise<string> {
    const prep = await this.prepare(i)
    return buildTextIndex(prep.template).nodes.map((n) => n.data).join('')
  }

  setAnnotations(list: Annotation[]) {
    this.annotations = list
    for (const i of this.ready.keys()) this.applyAnnotations(i)
  }

  private applyAnnotations(i: number) {
    const prep = this.ready.get(i)
    if (!prep) return
    this.annotationVersion++
    const targets = [prep.template, this.done.get(i)?.content].filter(Boolean) as HTMLElement[]
    for (const root of targets) {
      root.querySelectorAll('mark.bk-hl').forEach(unwrap)
      for (const a of this.annotations) {
        if (a.deleted || a.range.kind !== 'reflow' || a.range.section !== i) continue
        wrapRange(root, a.range.start, a.range.end, () => {
          const m = document.createElement('mark')
          m.className = `bk-hl bk-hl-${a.color}`
          m.dataset.annotation = a.id
          if (a.note) m.dataset.note = '1'
          return m
        })
      }
    }
  }

  /** Temporarily marks a search hit. */
  markSearch(section: number, start: number, end: number) {
    this.annotationVersion++
    for (const prep of this.ready.values()) prep.template.querySelectorAll('mark.bk-search').forEach(unwrap)
    const prep = this.ready.get(section)
    if (!prep) return
    wrapRange(prep.template, start, end, () => {
      const m = document.createElement('mark')
      m.className = 'bk-search'
      return m
    })
  }

  clearSearch() {
    this.annotationVersion++
    for (const prep of this.ready.values()) prep.template.querySelectorAll('mark.bk-search').forEach(unwrap)
  }

  destroy() {
    this.invalidateLayouts()
    this.measureRoot.remove()
    this.themeStyle.remove()
    for (const p of this.ready.values()) p.style.remove()
    this.book.destroy()
  }
}
