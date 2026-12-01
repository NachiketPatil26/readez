import { TextLayer } from 'pdfjs-dist'
import type { PDFPageProxy } from 'pdfjs-dist'
import type { Annotation, Locator } from '@/lib/db'
import type { PdfBook } from '@/lib/formats/types'
import type { PageBox, PagedEngine, PageRef, PageSide, ThemeColors } from './engine'

const hexToRgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

/**
 * Acrobat-style "replace document colours": white paper → theme paper, black ink → theme ink.
 * Only lightness is remapped; each pixel keeps its own colour (chroma), so anti-aliased
 * edges blend smoothly and coloured text/figures stay coloured but readable.
 */
export function recolorPixels(data: Uint8ClampedArray, paper: string, ink: string) {
  const [br, bg, bb] = hexToRgb(paper)
  const [fr, fg, fb] = hexToRgb(ink)
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const l = y / 255
    // target grey for this lightness on the theme's paper→ink ramp, plus the pixel's own chroma
    data[i] = fr + (br - fr) * l + (r - y)
    data[i + 1] = fg + (bg - fg) * l + (g - y)
    data[i + 2] = fb + (bb - fb) * l + (b - y)
  }
}

interface Rendered {
  url: string
  key: string
}

export class PdfEngine implements PagedEngine {
  readonly kind = 'pdf' as const
  readonly sectionCount = 1
  readonly book: PdfBook
  private box: PageBox = { width: 600, height: 800 }
  private colors: ThemeColors = { paper: '#ffffff', ink: '#1f1f1f', muted: '#777', name: 'light' }
  private recolor = true
  private cache = new Map<number, Rendered>()
  private inflight = new Map<number, Promise<Rendered>>()
  private pages = new Map<number, Promise<PDFPageProxy>>()
  private annotations: Annotation[] = []
  aspect = 0.7727 // width / height of the first page
  chapters: { page: number; label: string }[] = []

  constructor(book: PdfBook) {
    this.book = book
  }

  async init() {
    const p = await this.page(0)
    const vp = p.getViewport({ scale: 1 })
    this.aspect = vp.width / vp.height
    const flat: { page: number; label: string }[] = []
    const walk = (items: PdfBook['toc'], depth: number) => {
      for (const t of items) {
        const page = Number(t.href)
        if (page >= 0) flat.push({ page, label: t.label })
        if (t.subitems && depth < 1) walk(t.subitems, depth + 1)
      }
    }
    walk(this.book.toc, 0)
    this.chapters = flat.sort((a, b) => a.page - b.page)
  }

  private page(i: number) {
    let p = this.pages.get(i)
    if (!p) {
      p = this.book.doc.getPage(i + 1)
      this.pages.set(i, p)
    }
    return p
  }

  configure(box: PageBox, colors: ThemeColors, recolor: boolean) {
    const key = (b: PageBox, c: ThemeColors, r: boolean) => `${b.width}x${b.height}:${r && c.name !== 'light' ? c.paper + c.ink : 'orig'}`
    if (key(box, colors, recolor) !== key(this.box, this.colors, this.recolor)) {
      for (const r of this.cache.values()) URL.revokeObjectURL(r.url)
      this.cache.clear()
      this.inflight.clear()
    }
    this.box = box
    this.colors = colors
    this.recolor = recolor
  }

  async layoutSection() {
    return this.book.numPages
  }

  pageCount() {
    return this.book.numPages
  }

  private fit(vpW: number, vpH: number) {
    const scale = Math.min(this.box.width / vpW, this.box.height / vpH)
    return { scale, w: vpW * scale, h: vpH * scale }
  }

  private render(index: number): Promise<Rendered> {
    const cached = this.cache.get(index)
    if (cached) return Promise.resolve(cached)
    let p = this.inflight.get(index)
    if (!p) {
      const box = this.box
      const colors = this.colors
      const recolor = this.recolor && colors.name !== 'light'
      p = (async () => {
        const page = await this.page(index)
        const base = page.getViewport({ scale: 1 })
        const { scale } = this.fit(base.width, base.height)
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const viewport = page.getViewport({ scale: scale * dpr })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        await page.render({ canvas, viewport, background: '#ffffff' }).promise
        if (recolor) {
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!
          const img = ctx.getImageData(0, 0, canvas.width, canvas.height)
          recolorPixels(img.data, colors.paper, colors.ink)
          ctx.putImageData(img, 0, 0)
        }
        const blob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), 'image/png'))
        canvas.width = canvas.height = 0
        const rendered = { url: URL.createObjectURL(blob), key: `${box.width}x${box.height}` }
        if (box === this.box) {
          this.cache.set(index, rendered)
          this.trim(index)
        }
        return rendered
      })()
      this.inflight.set(index, p)
      p.finally(() => this.inflight.delete(index))
    }
    return p
  }

  private trim(center: number) {
    if (this.cache.size <= 24) return
    const far = [...this.cache.keys()].sort((a, b) => Math.abs(b - center) - Math.abs(a - center))
    for (const k of far.slice(0, this.cache.size - 24)) {
      URL.revokeObjectURL(this.cache.get(k)!.url)
      this.cache.delete(k)
    }
  }

  fillPage(el: HTMLElement, ref: PageRef, side: PageSide) {
    const box = this.box
    el.classList.add('reader-page')
    el.classList.toggle('is-left', side === 'left')
    el.classList.toggle('is-right', side === 'right')
    el.innerHTML = ''
    el.style.width = `${box.width}px`
    el.style.height = `${box.height}px`
    if (ref.blank) return
    const index = ref.page
    el.dataset.page = String(index)
    const holder = document.createElement('div')
    holder.className = 'pdf-page'
    el.appendChild(holder)
    const token = String(Math.random())
    el.dataset.token = token

    void this.page(index).then(async (page) => {
      const base = page.getViewport({ scale: 1 })
      const { scale, w, h } = this.fit(base.width, base.height)
      Object.assign(holder.style, {
        width: `${w}px`,
        height: `${h}px`,
        left: `${(box.width - w) / 2}px`,
        top: `${(box.height - h) / 2}px`,
      })
      const rendered = await this.render(index)
      if (el.dataset.token !== token) return
      const img = document.createElement('img')
      img.alt = ''
      img.draggable = false
      img.decoding = 'async'
      img.src = rendered.url
      // decode off the main thread before showing, so a turn never stalls on image decoding
      await img.decode().catch(() => {})
      if (el.dataset.token !== token) return
      holder.prepend(img)
      // highlights
      for (const a of this.annotations) {
        if (a.deleted || a.range.kind !== 'page' || a.range.page !== index) continue
        for (const [x, y, rw, rh] of a.range.rects) {
          const d = document.createElement('div')
          d.className = `pdf-hl bk-hl-${a.color}`
          d.dataset.annotation = a.id
          Object.assign(d.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${rw * 100}%`, height: `${rh * 100}%` })
          holder.appendChild(d)
        }
      }
      // selectable text layer
      const layer = document.createElement('div')
      layer.className = 'textLayer'
      layer.style.setProperty('--total-scale-factor', String(scale))
      layer.style.setProperty('--scale-round-x', '1px')
      layer.style.setProperty('--scale-round-y', '1px')
      holder.appendChild(layer)
      try {
        const tl = new TextLayer({
          textContentSource: page.streamTextContent(),
          container: layer,
          viewport: page.getViewport({ scale }),
        })
        await tl.render()
      } catch {
        /* text layer is optional */
      }
    })
  }

  percentOf(ref: PageRef) {
    return (ref.page + 1) / this.book.numPages
  }

  locatorOf(ref: PageRef): Locator {
    return { kind: 'page', page: ref.page }
  }

  async pageOf(loc: Locator): Promise<PageRef> {
    const page = loc.kind === 'page' ? loc.page : 0
    return { section: 0, page: Math.max(0, Math.min(this.book.numPages - 1, page)) }
  }

  async pageAtPercent(pct: number): Promise<PageRef> {
    return { section: 0, page: Math.max(0, Math.min(this.book.numPages - 1, Math.round(pct * (this.book.numPages - 1)))) }
  }

  chapterTitle(_s: number, page = 0) {
    let label = ''
    for (const c of this.chapters) {
      if (c.page <= page) label = c.label
      else break
    }
    return label || this.book.title
  }

  async pageText(index: number): Promise<string> {
    const page = await this.page(index)
    const tc = await page.getTextContent()
    return tc.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : '') : '')).join('')
  }

  setAnnotations(list: Annotation[]) {
    this.annotations = list
  }

  destroy() {
    for (const r of this.cache.values()) URL.revokeObjectURL(r.url)
    this.cache.clear()
    this.book.destroy()
  }
}
