/* Free book sources: Standard Ebooks (curated public-domain classics) and any OPDS catalog. */
import { importFile } from './library'
import { netFetch } from './platform'

export interface StoreBook {
  id: string
  title: string
  author: string
  cover?: string
  summary?: string
  /** direct EPUB (or other ebook) download */
  download?: { href: string; type: string }
  /** OPDS navigation link (a sub-catalog) */
  navigate?: string
  page?: string
}

const SE = 'https://standardebooks.org'

export const SE_TAGS = [
  { id: 'fiction', label: 'Fiction' },
  { id: 'mystery', label: 'Mystery' },
  { id: 'science-fiction', label: 'Sci-fi' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'adventure', label: 'Adventure' },
  { id: 'romance', label: 'Romance' },
  { id: 'horror', label: 'Horror' },
  { id: 'philosophy', label: 'Philosophy' },
  { id: 'poetry', label: 'Poetry' },
  { id: 'drama', label: 'Drama' },
  { id: 'nonfiction', label: 'Non-fiction' },
  { id: 'travel', label: 'Travel' },
]

const seEpub = (path: string) => {
  const p = path.replace(/^\/ebooks\//, '').replace(/\/$/, '')
  return `${SE}/ebooks/${p}/downloads/${p.split('/').join('_')}.epub?source=download`
}

const parseXml = (text: string, type: DOMParserSupportedType = 'application/xml') => new DOMParser().parseFromString(text, type)

async function getText(url: string, accept = '*/*') {
  const res = await netFetch(url, { headers: { accept } })
  if (!res.ok) throw new Error(`${new URL(url).hostname} responded ${res.status}`)
  return res.text()
}

/** Standard Ebooks: newest releases (Atom feed with covers + EPUB links). */
export async function seNewReleases(): Promise<StoreBook[]> {
  const doc = parseXml(await getText(`${SE}/feeds/atom/new-releases`, 'application/atom+xml'))
  return Array.from(doc.getElementsByTagName('entry')).map((e) => {
    const page = e.querySelector('link[rel="alternate"]')?.getAttribute('href') ?? ''
    const epub = Array.from(e.getElementsByTagName('link')).find(
      (l) => l.getAttribute('rel') === 'enclosure' && l.getAttribute('type') === 'application/epub+zip',
    )
    return {
      id: e.getElementsByTagName('id')[0]?.textContent ?? page,
      title: e.getElementsByTagName('title')[0]?.textContent ?? 'Untitled',
      author: Array.from(e.getElementsByTagName('author')).map((a) => a.getElementsByTagName('name')[0]?.textContent).filter(Boolean).join(', '),
      summary: e.getElementsByTagName('summary')[0]?.textContent ?? undefined,
      cover: e.getElementsByTagNameNS('http://search.yahoo.com/mrss/', 'thumbnail')[0]?.getAttribute('url') ?? undefined,
      download: epub ? { href: epub.getAttribute('href')!, type: 'application/epub+zip' } : page ? { href: seEpub(new URL(page).pathname), type: 'application/epub+zip' } : undefined,
      page,
    }
  })
}

/** Standard Ebooks: search / browse by subject. */
export async function seSearch(query: string, tag?: string, page = 1): Promise<StoreBook[]> {
  const params = new URLSearchParams({ 'per-page': '24', page: String(page), sort: query ? 'relevance' : 'popularity' })
  if (query) params.set('query', query)
  if (tag) params.append('tags[]', tag)
  const doc = parseXml(await getText(`${SE}/ebooks?${params}`, 'application/xhtml+xml,text/html'), 'text/html')
  return Array.from(doc.querySelectorAll('li[typeof="schema:Book"]')).map((li) => {
    const path = li.getAttribute('about') ?? ''
    const img = li.querySelector('img')?.getAttribute('src')
    return {
      id: path,
      title: li.querySelector('p:not(.author) [property="schema:name"]')?.textContent?.trim() ?? 'Untitled',
      author: Array.from(li.querySelectorAll('.author [property="schema:name"]')).map((a) => a.textContent?.trim()).join(', '),
      cover: img ? new URL(img, SE).href : undefined,
      download: { href: seEpub(path), type: 'application/epub+zip' },
      page: `${SE}${path}`,
    }
  })
}

// ---------- OPDS ----------

export interface OpdsFeed {
  title: string
  entries: StoreBook[]
  next?: string
  search?: string
}

const BOOK_TYPES = ['application/epub+zip', 'application/pdf', 'application/x-mobipocket-ebook', 'application/vnd.amazon.ebook', 'application/x-fictionbook+xml', 'application/vnd.comicbook+zip', 'text/plain']

export async function fetchOpds(url: string): Promise<OpdsFeed> {
  const text = await getText(url, 'application/atom+xml;profile=opds-catalog, application/atom+xml, application/xml')
  const doc = parseXml(text)
  if (doc.querySelector('parsererror')) throw new Error("That address didn't return an OPDS catalog.")
  const abs = (href: string | null | undefined) => (href ? new URL(href, url).href : undefined)
  const feedLinks = Array.from(doc.documentElement.children).filter((c) => c.localName === 'link')
  const entries: StoreBook[] = Array.from(doc.getElementsByTagName('entry')).map((e) => {
    const links = Array.from(e.getElementsByTagName('link'))
    const acq = links
      .filter((l) => (l.getAttribute('rel') ?? '').includes('acquisition') || BOOK_TYPES.includes(l.getAttribute('type') ?? ''))
      .sort((a, b) => BOOK_TYPES.indexOf(a.getAttribute('type') ?? '') - BOOK_TYPES.indexOf(b.getAttribute('type') ?? ''))
      .find((l) => BOOK_TYPES.includes((l.getAttribute('type') ?? '').split(';')[0]))
    const nav = links.find((l) => (l.getAttribute('type') ?? '').includes('atom+xml') && !(l.getAttribute('rel') ?? '').includes('acquisition'))
    const img = links.find((l) => /image(\/thumbnail)?$/.test(l.getAttribute('rel') ?? '') || (l.getAttribute('rel') ?? '').includes('opds-spec.org/image'))
    return {
      id: e.getElementsByTagName('id')[0]?.textContent ?? Math.random().toString(36),
      title: e.getElementsByTagName('title')[0]?.textContent?.trim() ?? 'Untitled',
      author: Array.from(e.getElementsByTagName('author')).map((a) => a.getElementsByTagName('name')[0]?.textContent).filter(Boolean).join(', '),
      summary: (e.getElementsByTagName('summary')[0] ?? e.getElementsByTagName('content')[0])?.textContent?.trim().slice(0, 400) || undefined,
      cover: abs(img?.getAttribute('href')),
      download: acq ? { href: abs(acq.getAttribute('href'))!, type: (acq.getAttribute('type') ?? '').split(';')[0] } : undefined,
      navigate: !acq && nav ? abs(nav.getAttribute('href')) : undefined,
    }
  })
  const searchLink = feedLinks.find((l) => l.getAttribute('rel') === 'search')
  let search: string | undefined
  if (searchLink) {
    const href = abs(searchLink.getAttribute('href'))!
    if (href.includes('{searchTerms}')) search = href
    else {
      try {
        const osd = parseXml(await getText(href, 'application/opensearchdescription+xml'))
        const tpl = Array.from(osd.getElementsByTagName('Url')).find((u) => (u.getAttribute('type') ?? '').includes('atom'))
        search = abs(tpl?.getAttribute('template'))
      } catch {
        /* no search */
      }
    }
  }
  return {
    title: doc.getElementsByTagName('title')[0]?.textContent?.trim() ?? 'Catalog',
    entries,
    next: abs(feedLinks.find((l) => l.getAttribute('rel') === 'next')?.getAttribute('href')),
    search,
  }
}

const EXT: Record<string, string> = {
  'application/epub+zip': 'epub',
  'application/pdf': 'pdf',
  'application/x-mobipocket-ebook': 'mobi',
  'application/vnd.amazon.ebook': 'azw3',
  'application/x-fictionbook+xml': 'fb2',
  'application/vnd.comicbook+zip': 'cbz',
  'text/plain': 'txt',
}

/** Downloads a book and adds it to the library. */
export async function getBook(b: StoreBook) {
  if (!b.download) throw new Error('No download available')
  const res = await netFetch(b.download.href, { headers: { accept: b.download.type } })
  if (!res.ok) throw new Error(`Download failed (${res.status})`)
  const blob = await res.blob()
  const ext = EXT[b.download.type] ?? 'epub'
  const name = `${b.title}${b.author ? ` - ${b.author}` : ''}`.replace(/[\\/:*?"<>|]/g, '').slice(0, 120)
  return importFile(new File([blob], `${name}.${ext}`, { type: b.download.type }))
}
