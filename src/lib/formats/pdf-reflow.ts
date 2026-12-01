/**
 * Converts a text-based PDF into a reflowable (EPUB-like) book: paragraphs, headings and chapters
 * are reconstructed from pdf.js text runs, so every text feature (fonts, spacing, bionic, themes)
 * works. Pages with little or no text (covers, full-page figures) are kept as images.
 */
import { OPS, Util } from 'pdfjs-dist'
import type { PDFPageProxy } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import type { PdfBook, ReflowBook, ReflowSection, TocItem } from './types'

interface Line {
  text: string
  x: number
  y: number // top-down
  size: number
  bold: boolean
}

interface Figure {
  /** viewport coords (top-down), scale 1 */
  x0: number
  y0: number
  x1: number
  y1: number
  key: string
}

interface PageText {
  lines: Line[]
  height: number
  width: number
  imageOnly: boolean
  figures: Figure[]
}

type Box = [number, number, number, number] // x0, y0, x1, y1 (top-down)

const isWhite = (c: unknown) => {
  if (typeof c !== 'string' || !c.startsWith('#') || c.length < 7) return false
  const n = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
  return n.every((v) => v > 240)
}

/**
 * Finds diagram / image regions on a page from its drawing operators (images, filled and stroked
 * shapes), merged into clusters. Text-only pages return nothing.
 */
async function findFigures(page: PDFPageProxy, lines: Line[]): Promise<Box[]> {
  const vp = page.getViewport({ scale: 1 })
  const ops = await page.getOperatorList()
  const W = vp.width
  const H = vp.height
  const boxes: Box[] = []
  let ctm = [1, 0, 0, 1, 0, 0]
  const stack: number[][] = []
  let fill: unknown = '#000000'
  const fillStack: unknown[] = []
  const mul = (m: number[], n: number[]) => [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ]
  const push = (minMax: number[], kind: 'image' | 'shape') => {
    const bb = [...minMax]
    Util.axialAlignedBoundingBox(minMax as unknown as [number, number, number, number], ctm, bb)
    const [x0, y0] = vp.convertToViewportPoint(bb[0], bb[1])
    const [x1, y1] = vp.convertToViewportPoint(bb[2], bb[3])
    const box: Box = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]
    const w = box[2] - box[0]
    const h = box[3] - box[1]
    if (w * h > W * H * 0.8) return // page background
    if (kind === 'shape' && (w < 3 || h < 3)) return // rules, underlines, hairlines
    if (w < 8 && h < 8) return
    boxes.push(box)
  }
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i]
    const args = ops.argsArray[i] as unknown[]
    switch (fn) {
      case OPS.save:
        stack.push(ctm)
        fillStack.push(fill)
        break
      case OPS.restore:
        ctm = stack.pop() ?? ctm
        fill = fillStack.length ? fillStack.pop() : fill
        break
      case OPS.transform:
        ctm = mul(ctm, args as number[])
        break
      case OPS.paintFormXObjectBegin:
        stack.push(ctm)
        if (Array.isArray(args?.[0]) && (args[0] as number[]).length === 6) ctm = mul(ctm, args[0] as number[])
        break
      case OPS.paintFormXObjectEnd:
        ctm = stack.pop() ?? ctm
        break
      case OPS.setFillRGBColor:
        fill = args?.[0]
        break
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        push([0, 0, 1, 1], 'image')
        break
      case OPS.constructPath: {
        const op = args?.[0] as number
        const minMax = args?.[2] as number[] | null
        if (!minMax || minMax.length !== 4 || !Number.isFinite(minMax[0])) break
        const painted = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.stroke, OPS.closeStroke, OPS.closeFillStroke].includes(op)
        if (!painted) break
        if ((op === OPS.fill || op === OPS.eoFill) && isWhite(fill)) break
        push(minMax, 'shape')
        break
      }
    }
  }
  if (!boxes.length) return []
  // cluster nearby boxes
  const gap = 14
  const merged: Box[] = []
  for (const b of boxes.sort((p, q) => p[1] - q[1])) {
    const hit = merged.find((m) => b[0] <= m[2] + gap && b[2] >= m[0] - gap && b[1] <= m[3] + gap && b[3] >= m[1] - gap)
    if (hit) {
      hit[0] = Math.min(hit[0], b[0])
      hit[1] = Math.min(hit[1], b[1])
      hit[2] = Math.max(hit[2], b[2])
      hit[3] = Math.max(hit[3], b[3])
    } else merged.push([...b])
  }
  // merging can create new overlaps; one more pass
  for (let again = true; again; ) {
    again = false
    for (let i = 0; i < merged.length; i++)
      for (let j = i + 1; j < merged.length; j++) {
        const a = merged[i]
        const b = merged[j]
        if (b[0] <= a[2] + gap && b[2] >= a[0] - gap && b[1] <= a[3] + gap && b[3] >= a[1] - gap) {
          a[0] = Math.min(a[0], b[0])
          a[1] = Math.min(a[1], b[1])
          a[2] = Math.max(a[2], b[2])
          a[3] = Math.max(a[3], b[3])
          merged.splice(j, 1)
          again = true
          j--
        }
      }
  }
  // grow each region over captions/labels that sit inside or touch it
  for (const r of merged) {
    for (const l of lines) {
      const ly0 = l.y - l.size
      const inside = l.x >= r[0] - 4 && l.x <= r[2] + 4 && ly0 >= r[1] - l.size * 1.6 && l.y <= r[3] + l.size * 1.2
      if (inside && l.text.length < 60) {
        r[1] = Math.min(r[1], ly0 - 2)
        r[3] = Math.max(r[3], l.y + 3)
      }
    }
  }
  return merged.filter(([x0, y0, x1, y1]) => {
    const w = x1 - x0
    const h = y1 - y0
    // a real figure: reasonably big, not a full-width text box/background
    if (h < 36 || w < 60) return false
    if (w * h < W * H * 0.02) return false
    // regions mostly filled by long running text are text boxes, not diagrams
    const inside = lines.filter((l) => l.x >= x0 && l.x <= x1 && l.y >= y0 && l.y <= y1)
    const longText = inside.filter((l) => l.text.length > 70).length
    return longText <= 2
  })
}

async function cropFigures(page: PDFPageProxy, figs: Box[]): Promise<(Blob | null)[]> {
  const scale = 2.2
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport, background: '#ffffff' }).promise
  const out: (Blob | null)[] = []
  for (const [x0, y0, x1, y1] of figs) {
    out.push(null)
    const pad = 6
    const sx = Math.max(0, (x0 - pad) * scale)
    const sy = Math.max(0, (y0 - pad) * scale)
    const sw = Math.min(canvas.width - sx, (x1 - x0 + pad * 2) * scale)
    const sh = Math.min(canvas.height - sy, (y1 - y0 + pad * 2) * scale)
    // trim blank margins around the drawing
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    const px = ctx.getImageData(Math.round(sx), Math.round(sy), Math.max(1, Math.round(sw)), Math.max(1, Math.round(sh)))
    let minX = px.width
    let minY = px.height
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < px.height; y++) {
      for (let x = 0; x < px.width; x++) {
        const i = (y * px.width + x) * 4
        if (px.data[i] < 244 || px.data[i + 1] < 244 || px.data[i + 2] < 244) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    if (maxX < 0) continue
    const m = 14
    const cx = Math.max(0, minX - m)
    const cy = Math.max(0, minY - m)
    const cw = Math.min(px.width - cx, maxX - minX + m * 2)
    const ch = Math.min(px.height - cy, maxY - minY + m * 2)
    const c = document.createElement('canvas')
    c.width = cw
    c.height = ch
    c.getContext('2d')!.drawImage(canvas, sx + cx, sy + cy, cw, ch, 0, 0, cw, ch)
    out[out.length - 1] = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'))
  }
  canvas.width = canvas.height = 0
  return out
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

async function pageLines(page: PDFPageProxy): Promise<PageText> {
  const vp = page.getViewport({ scale: 1 })
  const tc = await page.getTextContent()
  const styles = tc.styles as Record<string, { fontFamily?: string }>
  const runs = (tc.items as TextItem[]).filter((i) => 'str' in i && i.str.length)
  const lines: Line[] = []
  let cur: Line | null = null
  let lastRight = 0
  for (const it of runs) {
    const [a, b, , , e, f] = it.transform
    const size = Math.hypot(a, b) || it.height || 10
    const x = e
    const y = vp.height - f
    const bold = /bold|black|heavy|semibold/i.test(it.fontName + ' ' + (styles[it.fontName]?.fontFamily ?? ''))
    if (cur && Math.abs(y - cur.y) < size * 0.45) {
      // same line: insert a space if there's a visible gap
      const gap = x - lastRight
      const needsSpace = gap > size * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ')
      cur.text += (needsSpace ? ' ' : '') + it.str
      cur.size = Math.max(cur.size, size)
      cur.bold = cur.bold && bold
    } else {
      if (cur) lines.push(cur)
      cur = { text: it.str, x, y, size, bold }
    }
    lastRight = x + (it.width ?? 0)
    if (it.hasEOL && cur) {
      lines.push(cur)
      cur = null
    }
  }
  if (cur) lines.push(cur)
  const cleaned = lines
    .map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text)
    .sort((p, q) => p.y - q.y || p.x - q.x)
  const chars = cleaned.reduce((n, l) => n + l.text.length, 0)
  return { lines: cleaned, height: vp.height, width: vp.width, imageOnly: chars < 40, figures: [] }
}

/** Lines that repeat at the top/bottom of many pages are running headers/footers. */
function findRunningLines(pages: PageText[]): Set<string> {
  const counts = new Map<string, number>()
  for (const p of pages) {
    const seen = new Set<string>()
    for (const l of p.lines) {
      const edge = l.y < p.height * 0.1 || l.y > p.height * 0.9
      if (!edge) continue
      const key = l.text.replace(/\d+/g, '#').toLowerCase()
      if (!seen.has(key)) {
        seen.add(key)
        counts.set(key, (counts.get(key) ?? 0) + 1)
      }
    }
  }
  const min = Math.max(3, pages.length * 0.15)
  return new Set([...counts].filter(([, n]) => n >= min).map(([k]) => k))
}

function pageToHtml(p: PageText, bodySize: number, running: Set<string>, carry: { open: string | null }): string {
  const out: string[] = []
  const inFigure = (l: Line) => p.figures.some((f) => l.x >= f.x0 - 2 && l.x <= f.x1 && l.y >= f.y0 && l.y - l.size <= f.y1)
  const lines = p.lines.filter((l) => {
    if (inFigure(l)) return false
    const edge = l.y < p.height * 0.1 || l.y > p.height * 0.9
    if (!edge) return true
    if (/^[\divxlc]+$/i.test(l.text) || /^(page\s+)?\d+(\s+of\s+\d+)?$/i.test(l.text)) return false
    return !running.has(l.text.replace(/\d+/g, '#').toLowerCase())
  })
  const gaps = lines.slice(1).map((l, i) => l.y - lines[i].y).filter((g) => g > 0 && g < bodySize * 3)
  const lineGap = median(gaps) || bodySize * 1.3
  const leftEdge = median(lines.filter((l) => Math.abs(l.size - bodySize) < 1).map((l) => l.x)) || 0

  let para: string | null = carry.open
  const flush = () => {
    if (para) out.push(`<p>${esc(para)}</p>`)
    para = null
  }
  const figs = [...p.figures].sort((a, b) => a.y0 - b.y0)
  const emitFiguresBefore = (y: number) => {
    while (figs.length && figs[0].y0 <= y) {
      const f = figs.shift()!
      flush()
      out.push(`<figure class="pdf-figure pdf-inline"><img src="${IMG_KEY(f.key)}" alt=""></figure>`)
    }
  }
  lines.forEach((l, i) => {
    emitFiguresBefore(l.y - l.size)
    const prev = lines[i - 1]
    const heading = l.size >= bodySize * 1.22 && l.text.length < 160
    if (heading) {
      flush()
      const lvl = l.size >= bodySize * 1.7 ? 'h1' : l.size >= bodySize * 1.4 ? 'h2' : 'h3'
      // merge multi-line headings
      const last = out[out.length - 1]
      if (prev && last?.startsWith(`<${lvl}>`) && l.y - prev.y < l.size * 1.8) {
        out[out.length - 1] = last.replace(`</${lvl}>`, ` ${esc(l.text)}</${lvl}>`)
      } else out.push(`<${lvl}>${esc(l.text)}</${lvl}>`)
      return
    }
    const bigGap = prev && l.y - prev.y > lineGap * 1.45
    const indented = l.x - leftEdge > bodySize * 0.8 && l.x - leftEdge < bodySize * 6
    const prevShort = prev && para !== null && prev.text.length < 40 && /[.!?:"”’)]$/.test(prev.text)
    if (para === null || bigGap || indented || prevShort) {
      flush()
      para = l.text
    } else if (/[A-Za-z]-$/.test(para) && /^[a-z]/.test(l.text)) {
      para = para.slice(0, -1) + l.text // re-join hyphenated words
    } else {
      para += ` ${l.text}`
    }
  })
  emitFiguresBefore(Infinity)
  // a paragraph that runs onto the next page stays open
  const unfinished = para !== null && !/[.!?:"”’)]$/.test(para as string)
  carry.open = unfinished ? para : null
  if (!unfinished) flush()
  return out.join('\n')
}

async function renderPageImage(page: PDFPageProxy): Promise<Blob> {
  const vp1 = page.getViewport({ scale: 1 })
  const scale = Math.min(2, 1400 / vp1.height)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(viewport.width)
  canvas.height = Math.round(viewport.height)
  await page.render({ canvas, viewport, background: '#ffffff' }).promise
  return new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/jpeg', 0.86))
}

export interface PageMarker {
  page: number
  section: number
}

export type FlowBook = ReflowBook & {
  /** section index containing each PDF page */
  pageSection: number[]
  /** id of the marker element placed at the start of a page */
  markerId: (page: number) => string
}

/** Checks whether a PDF has enough real text to reflow. */
export async function pdfHasText(pdf: PdfBook): Promise<boolean> {
  const sample = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => Math.floor((i / 10) * pdf.numPages))
  let chars = 0
  for (const i of [...new Set(sample)]) {
    const tc = await (await pdf.doc.getPage(i + 1)).getTextContent()
    chars += (tc.items as TextItem[]).reduce((n, it) => n + ('str' in it ? it.str.length : 0), 0)
  }
  return chars > 600
}

interface FlowCache {
  v: number
  htmls: string[]
  starts: number[]
  pageSection: number[]
  imagePages: string[]
}
const CACHE_VERSION = 3
const IMG = (p: number | string) => `{{folio-img:${p}}}`
const IMG_KEY = (key: string) => IMG(key)

/** Converted output is cached per file, so reopening a PDF in flowing-text mode is instant. */
export interface FlowCacheStore {
  get(key: string): Promise<Blob | undefined>
  put(key: string, blob: Blob): Promise<void>
}

export async function pdfToFlowBook(
  pdf: PdfBook,
  onProgress?: (done: number, total: number) => void,
  cache?: { store: FlowCacheStore; hash: string },
): Promise<FlowBook> {
  const n = pdf.numPages
  const figureBlobs = new Map<string, Blob>()
  const cacheKey = cache ? `${cache.hash}#flow-v${CACHE_VERSION}` : ''
  const cached = cache ? await cache.store.get(cacheKey).then(async (b) => (b ? (JSON.parse(await b.text()) as FlowCache) : null)).catch(() => null) : null
  if (cached?.v === CACHE_VERSION) {
    const urls = new Map<string, string>()
    for (const p of cached.imagePages) {
      const blob = await cache!.store.get(`${cache!.hash}#flow-img-${p}`)
      if (blob) urls.set(p, URL.createObjectURL(blob))
    }
    const htmls = cached.htmls.map((h) => h.replace(/\{\{folio-img:([\w-]+)\}\}/g, (_, p) => urls.get(String(p)) ?? ''))
    return assemble(pdf, htmls, cached.starts, cached.pageSection)
  }

  const pages: PageText[] = []
  for (let i = 0; i < n; i++) {
    const page = await pdf.doc.getPage(i + 1)
    const pt = await pageLines(page)
    if (!pt.imageOnly) {
      const regions = await findFigures(page, pt.lines).catch(() => [])
      if (regions.length) {
        const blobs = await cropFigures(page, regions)
        regions.forEach(([x0, y0, x1, y1], k) => {
          if (!blobs[k]) return
          const key = `${i}-${k}`
          pt.figures.push({ x0, y0, x1, y1, key })
          figureBlobs.set(key, blobs[k])
        })
      }
    }
    pages.push(pt)
    if (i % 8 === 0) {
      onProgress?.(i, n)
      await new Promise((r) => setTimeout(r))
    }
  }
  onProgress?.(n, n)
  const sizes = pages.flatMap((p) => p.lines.flatMap((l) => Array(Math.min(l.text.length, 200)).fill(Math.round(l.size * 2) / 2)))
  const bodySize = median(sizes) || 10
  const running = findRunningLines(pages)

  // chapter starts: the PDF outline, or every ~12 pages as a fallback
  const flatToc: { page: number; label: string; depth: number }[] = []
  const walk = (items: TocItem[], depth: number) => {
    for (const t of items) {
      const p = Number(t.href)
      if (p >= 0) flatToc.push({ page: p, label: t.label, depth })
      if (t.subitems) walk(t.subitems, depth + 1)
    }
  }
  walk(pdf.toc, 0)
  let starts = [...new Set(flatToc.filter((t) => t.depth === 0).map((t) => t.page))].sort((a, b) => a - b)
  if (starts.length < 2) starts = Array.from({ length: Math.ceil(n / 12) }, (_, i) => i * 12)
  if (starts[0] !== 0) starts.unshift(0)

  const pageSection: number[] = []
  const markerId = (page: number) => `pdfpage-${page}`
  const carry = { open: null as string | null }
  const htmls: string[] = []
  const imageBlobs = new Map<string, Blob>(figureBlobs)
  for (let si = 0; si < starts.length; si++) {
    const from = starts[si]
    const to = si + 1 < starts.length ? starts[si + 1] : n
    const parts: string[] = []
    for (let p = from; p < to; p++) {
      pageSection[p] = si
      parts.push(`<span id="${markerId(p)}" class="pdf-page-marker"></span>`)
      if (pages[p].imageOnly) {
        if (carry.open) {
          parts.push(`<p>${esc(carry.open)}</p>`)
          carry.open = null
        }
        const blob = await renderPageImage(await pdf.doc.getPage(p + 1))
        imageBlobs.set(String(p), blob)
        parts.push(`<figure class="pdf-figure"><img src="${IMG(p)}" alt="Page ${p + 1}"></figure>`)
      } else parts.push(pageToHtml(pages[p], bodySize, running, carry))
    }
    if (carry.open && si === starts.length - 1) parts.push(`<p>${esc(carry.open)}</p>`)
    htmls.push(parts.join('\n'))
  }

  if (cache) {
    const data: FlowCache = { v: CACHE_VERSION, htmls, starts, pageSection, imagePages: [...imageBlobs.keys()] }
    await Promise.all([
      cache.store.put(cacheKey, new Blob([JSON.stringify(data)], { type: 'application/json' })),
      ...[...imageBlobs].map(([p, b]) => cache.store.put(`${cache.hash}#flow-img-${p}`, b)),
    ]).catch(() => {})
  }
  const urls = new Map([...imageBlobs].map(([p, b]) => [p, URL.createObjectURL(b)]))
  return assemble(
    pdf,
    htmls.map((h) => h.replace(/\{\{folio-img:([\w-]+)\}\}/g, (_, p) => urls.get(String(p)) ?? '')),
    starts,
    pageSection,
  )
}

function assemble(pdf: PdfBook, htmls: string[], starts: number[], pageSection: number[]): FlowBook {
  const markerId = (page: number) => `pdfpage-${page}`
  const css = `
    .pdf-figure { margin: 0; text-align: center; break-after: page; }
    .pdf-figure img { max-width: 100%; }
    .pdf-inline { margin: 1em 0; break-after: auto; break-inside: avoid; }
    .pdf-inline img { border-radius: 6px; }
    p { margin: 0 0 .7em; }
  `
  const sections: ReflowSection[] = htmls.map((html, i) => ({
    id: `pdf-s${i}`,
    size: Math.max(html.length, 200),
    async load() {
      const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html')
      return { doc, css: [css] }
    },
  }))

  // TOC: every outline entry points at its page marker
  const mapToc = (items: TocItem[]): TocItem[] =>
    items.map((t) => ({
      label: t.label,
      href: Number(t.href) >= 0 ? markerId(Number(t.href)) : '',
      subitems: t.subitems ? mapToc(t.subitems) : undefined,
    }))
  const toc = pdf.toc.length ? mapToc(pdf.toc) : starts.map((p, i) => ({ label: `Part ${i + 1}`, href: markerId(p) }))

  return {
    kind: 'reflow',
    format: 'pdf',
    title: pdf.title,
    author: pdf.author,
    dir: 'ltr',
    fixedLayout: false,
    sections,
    toc,
    pageSection,
    markerId,
    getCover: () => pdf.getCover(),
    async resolve(href) {
      const m = /^pdfpage-(\d+)$/.exec(href)
      if (!m) return null
      const page = Number(m[1])
      const index = pageSection[page]
      if (index === undefined) return null
      return { index, anchor: (doc: Document) => doc.getElementById(href) }
    },
    destroy: () => pdf.destroy(),
  }
}
