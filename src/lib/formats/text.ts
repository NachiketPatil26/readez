/* TXT, Markdown, HTML and DOCX → chapters → reflowable book. */
import type { BookFormat } from '@/lib/db'
import type { ReflowBook, ReflowSection, TocItem } from './types'

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function decodeText(buf: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8').decode(buf)
  // lots of U+FFFD means it probably wasn't UTF-8
  const bad = (utf8.match(/�/g) ?? []).length
  if (bad > 8 && bad / utf8.length > 0.001) return new TextDecoder('windows-1252').decode(buf)
  return utf8.replace(/^﻿/, '')
}

const CHAPTER_RE =
  /^\s*((chapter|part|book|section|prologue|epilogue|preface|introduction|foreword|afterword|appendix)\b[^\n]{0,80}|[IVXLC]{1,7}\.?|\d{1,3}\.)\s*$/i

/** Plain text → HTML with chapters detected from heading-like lines. */
export function txtToHtml(text: string): string {
  const normalized = text.replace(/\r\n?/g, '\n')
  const hasBlankLines = /\n\s*\n/.test(normalized)
  const blocks = hasBlankLines ? normalized.split(/\n\s*\n/) : normalized.split('\n')
  const out: string[] = []
  for (const raw of blocks) {
    const block = raw.trim()
    if (!block) continue
    const single = !block.includes('\n')
    if (single && block.length < 90 && CHAPTER_RE.test(block)) {
      out.push(`<h2>${escapeHtml(block)}</h2>`)
    } else {
      out.push(`<p>${escapeHtml(hasBlankLines ? block.replace(/\s*\n\s*/g, ' ') : block)}</p>`)
    }
  }
  return out.join('\n')
}

/** Small, dependency-free Markdown → HTML (headings, emphasis, lists, quotes, code, links, images, rules). */
export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const out: string[] = []
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">')
      .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, '<strong>$1$2</strong>')
      .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>')
  let para: string[] = []
  let list: { tag: 'ul' | 'ol'; items: string[] } | null = null
  let quote: string[] = []
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(' '))}</p>`)
    para = []
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`)
    list = null
    if (quote.length) out.push(`<blockquote><p>${inline(quote.join(' '))}</p></blockquote>`)
    quote = []
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/^```/.test(line)) {
      flush()
      const code: string[] = []
      while (++i < lines.length && !/^```/.test(lines[i])) code.push(lines[i])
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`)
      continue
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line)
    if (h) {
      flush()
      out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`)
      continue
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush()
      out.push('<hr>')
      continue
    }
    const ul = /^\s*[-*+]\s+(.*)$/.exec(line)
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line)
    if (ul || ol) {
      const tag = ul ? 'ul' : 'ol'
      if (para.length || quote.length || (list && list.tag !== tag)) flush()
      list ??= { tag, items: [] }
      list.items.push((ul ?? ol)![1])
      continue
    }
    const q = /^>\s?(.*)$/.exec(line)
    if (q) {
      if (para.length || list) flush()
      quote.push(q[1])
      continue
    }
    if (!line.trim()) {
      flush()
      continue
    }
    if (list) flush()
    para.push(line.trim())
  }
  flush()
  return out.join('\n')
}

const CHUNK = 60_000

/** Splits an HTML body into sections at h1/h2 (or into size-based chunks). */
export function htmlToBook(opts: {
  html: string
  css?: string
  title: string
  author: string
  format: BookFormat
}): ReflowBook {
  const doc = new DOMParser().parseFromString(`<body>${opts.html}</body>`, 'text/html')
  const body = doc.body
  const headings = Array.from(body.querySelectorAll(':scope > h1, :scope > h2'))
  const groups: { title: string; nodes: Node[] }[] = []
  let current: { title: string; nodes: Node[] } = { title: '', nodes: [] }
  let currentSize = 0
  for (const node of Array.from(body.childNodes)) {
    const isHeading = headings.includes(node as Element)
    const len = node.textContent?.length ?? 0
    if ((isHeading && current.nodes.some((n) => n.textContent?.trim())) || currentSize + len > CHUNK * 1.5) {
      groups.push(current)
      current = { title: '', nodes: [] }
      currentSize = 0
    }
    if (isHeading && !current.title) current.title = node.textContent?.trim() ?? ''
    current.nodes.push(node)
    currentSize += len
  }
  if (current.nodes.length) groups.push(current)
  if (!groups.length) groups.push({ title: '', nodes: [] })

  const sections: ReflowSection[] = groups.map((g, i) => {
    const html = g.nodes
      .map((n) => (n.nodeType === Node.ELEMENT_NODE ? (n as Element).outerHTML : escapeHtml(n.textContent ?? '')))
      .join('')
    return {
      id: `s${i}`,
      size: html.length,
      async load() {
        const d = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, 'text/html')
        return { doc: d, css: opts.css ? [opts.css] : [] }
      },
    }
  })

  const toc: TocItem[] = groups
    .map((g, i) => ({ label: g.title, href: String(i) }))
    .filter((t) => t.label)

  return {
    kind: 'reflow',
    format: opts.format,
    title: opts.title,
    author: opts.author,
    dir: 'ltr',
    fixedLayout: false,
    sections,
    toc,
    getCover: async () => null,
    resolve: async (href) => {
      const index = Number(href)
      return Number.isInteger(index) && index >= 0 && index < sections.length ? { index } : null
    },
    destroy: () => {},
  }
}

const baseName = (name: string) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim()

export async function loadTextBook(file: File, format: BookFormat): Promise<ReflowBook> {
  const buf = await file.arrayBuffer()
  let title = baseName(file.name)
  let author = ''
  let html: string
  let css: string | undefined
  if (format === 'docx') {
    const mammoth = await import('mammoth')
    const res = await mammoth.convertToHtml({ arrayBuffer: buf })
    html = res.value
  } else if (format === 'html') {
    const doc = new DOMParser().parseFromString(decodeText(buf), 'text/html')
    title = doc.title?.trim() || title
    author = doc.querySelector('meta[name="author"]')?.getAttribute('content') ?? ''
    doc.querySelectorAll('script, iframe, object, embed').forEach((el) => el.remove())
    css = Array.from(doc.querySelectorAll('style'))
      .map((s) => s.textContent)
      .join('\n')
    html = doc.body.innerHTML
  } else if (format === 'md') {
    const text = decodeText(buf)
    html = markdownToHtml(text)
    const h1 = /^#\s+(.+)$/m.exec(text)
    if (h1) title = h1[1].trim()
  } else {
    html = txtToHtml(decodeText(buf))
  }
  // "Title - Author" / "Author - Title" filenames are common; keep it simple: "Title by Author"
  const by = /^(.*)\s+by\s+(.*)$/i.exec(title)
  if (by && !author) {
    title = by[1]
    author = by[2]
  }
  return htmlToBook({ html, css, title, author, format })
}
