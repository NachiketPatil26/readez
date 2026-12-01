/* EPUB, MOBI / AZW3 (KF8), FB2 / FBZ and CBZ via foliate-js (vendored from its official repo). */
import type { BookFormat } from '@/lib/db'
import type { ReflowBook, ReflowSection, SectionContent, TocItem } from './types'

type AnyObj = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const langMap = (x: unknown): string => {
  if (!x) return ''
  if (typeof x === 'string') return x
  if (typeof x === 'object') {
    const v = Object.values(x as AnyObj)[0]
    return typeof v === 'string' ? v : ''
  }
  return ''
}

const contributors = (x: unknown): string => {
  const one = (c: unknown) => (typeof c === 'string' ? c : langMap((c as AnyObj)?.name))
  if (Array.isArray(x)) return x.map(one).filter(Boolean).join(', ')
  return one(x)
}

async function makeZipLoader(file: Blob) {
  const { configure, ZipReader, BlobReader, TextWriter, BlobWriter } = await import('@foliate/vendor/zip.js')
  configure({ useWebWorkers: false })
  const reader = new ZipReader(new BlobReader(file))
  const entries: AnyObj[] = await reader.getEntries()
  const map = new Map(entries.map((e) => [e.filename, e]))
  const load =
    (f: (entry: AnyObj, ...args: unknown[]) => unknown) =>
    (name: string, ...args: unknown[]) =>
      map.has(name) ? f(map.get(name)!, ...args) : null
  const loadText = load((entry) => entry.getData(new TextWriter()))
  const loadBlob = load((entry, type) => entry.getData(new BlobWriter(type)))
  const getSize = (name: string) => map.get(name)?.uncompressedSize ?? 0
  return { entries, loadText, loadBlob, getSize }
}

async function openFoliate(file: File, format: BookFormat): Promise<AnyObj> {
  if (format === 'epub' || format === 'cbz' || format === 'fbz') {
    const loader = await makeZipLoader(file)
    if (format === 'cbz') {
      const { makeComicBook } = await import('@foliate/comic-book.js')
      return makeComicBook(loader, file)
    }
    if (format === 'fbz') {
      const { makeFB2 } = await import('@foliate/fb2.js')
      const entry = loader.entries.find((e) => e.filename.endsWith('.fb2')) ?? loader.entries[0]
      return makeFB2(await loader.loadBlob(entry.filename))
    }
    const { EPUB } = await import('@foliate/epub.js')
    return new EPUB(loader).init()
  }
  if (format === 'mobi' || format === 'azw3') {
    const { MOBI } = await import('@foliate/mobi.js')
    const fflate = await import('@foliate/vendor/fflate.js')
    return new MOBI({ unzlib: fflate.unzlibSync }).open(file)
  }
  if (format === 'fb2') {
    const { makeFB2 } = await import('@foliate/fb2.js')
    return makeFB2(file)
  }
  throw new Error(`Unsupported format: ${format}`)
}

const parser = new DOMParser()

export function parseMarkup(text: string, preferXml: boolean): Document {
  if (preferXml) {
    const doc = parser.parseFromString(text, 'application/xhtml+xml')
    if (!doc.querySelector('parsererror')) return doc
  }
  return parser.parseFromString(text, 'text/html')
}

async function sectionContent(url: string): Promise<SectionContent> {
  const res = await fetch(url)
  const type = res.headers.get('content-type') ?? ''
  const text = await res.text()
  const doc = parseMarkup(text, /xml|xhtml|svg/.test(type) || text.trimStart().startsWith('<?xml'))
  const css: string[] = []
  for (const el of Array.from(doc.querySelectorAll('link[rel~="stylesheet" i], style'))) {
    if (el.localName === 'style') css.push(el.textContent ?? '')
    else {
      const href = el.getAttribute('href')
      if (href) {
        try {
          css.push(await (await fetch(href)).text())
        } catch {
          /* missing stylesheet */
        }
      }
    }
    el.remove()
  }
  return { doc, css }
}

function viewportSize(doc: Document): { width: number; height: number } | null {
  const meta = doc.querySelector('meta[name="viewport"]')?.getAttribute('content')
  if (meta) {
    const w = /width\s*=\s*([\d.]+)/.exec(meta)?.[1]
    const h = /height\s*=\s*([\d.]+)/.exec(meta)?.[1]
    if (w && h) return { width: +w, height: +h }
  }
  const svg = doc.querySelector('svg[viewBox]')?.getAttribute('viewBox')?.split(/[\s,]+/)
  if (svg?.length === 4) return { width: +svg[2], height: +svg[3] }
  return null
}

export async function loadFoliateBook(file: File, format: BookFormat): Promise<ReflowBook> {
  const book = await openFoliate(file, format)
  const fixedLayout = book.rendition?.layout === 'pre-paginated'

  const sections: ReflowSection[] = (book.sections as AnyObj[])
    .filter(Boolean)
    .map((s, i) => {
      const section: ReflowSection = {
        id: String(s.id ?? i),
        size: s.size ?? 0,
        async load() {
          const url: string = await s.load()
          const content = await sectionContent(url)
          if (fixedLayout) {
            section.fixed = viewportSize(content.doc) ?? undefined
            if (!section.fixed) {
              const img = content.doc.querySelector('img') as HTMLImageElement | null
              if (img?.getAttribute('src')) {
                const probe = new Image()
                probe.src = img.getAttribute('src')!
                await probe.decode().catch(() => {})
                if (probe.naturalWidth) section.fixed = { width: probe.naturalWidth, height: probe.naturalHeight }
              }
            }
            section.fixed ??= { width: 1200, height: 1800 }
          }
          return content
        },
        unload: () => s.unload?.(),
        resolveHref: s.resolveHref ? (href: string) => s.resolveHref(href) : undefined,
      }
      return section
    })

  const mapToc = (items: AnyObj[] | undefined): TocItem[] =>
    (items ?? []).map((t) => ({
      label: langMap(t.label).trim() || 'Untitled',
      href: String(t.href ?? ''),
      subitems: t.subitems?.length ? mapToc(t.subitems) : undefined,
    }))

  const meta = book.metadata ?? {}
  const title = langMap(meta.title) || file.name.replace(/\.[^.]+$/, '')

  return {
    kind: 'reflow',
    format,
    title,
    author: contributors(meta.author) || contributors(meta.creator) || '',
    language: Array.isArray(meta.language) ? meta.language[0] : meta.language,
    dir: book.dir === 'rtl' ? 'rtl' : 'ltr',
    fixedLayout,
    sections,
    toc: mapToc(book.toc),
    getCover: async () => {
      try {
        return (await book.getCover?.()) ?? null
      } catch {
        return null
      }
    },
    async resolve(href: string) {
      try {
        const r = await book.resolveHref(href)
        if (!r || r.index < 0) return null
        return { index: r.index, anchor: r.anchor }
      } catch {
        return null
      }
    },
    destroy: () => book.destroy?.(),
  }
}
