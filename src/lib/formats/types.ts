import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { BookFormat } from '@/lib/db'

export interface TocItem {
  label: string
  /** opaque link understood by the book's `resolve` */
  href: string
  subitems?: TocItem[]
}

export interface ResolvedTarget {
  /** reflowable section index or (for PDF) page index */
  index: number
  /** returns the anchored element inside the section document, if any */
  anchor?: (doc: Document) => Element | null | number
}

export interface SectionContent {
  doc: Document
  /** stylesheet texts belonging to this section (resources already resolved to blob: URLs) */
  css: string[]
}

export interface ReflowSection {
  id: string
  size: number
  /** pre-paginated (fixed layout) sections render as exactly one page */
  fixed?: { width: number; height: number }
  load(): Promise<SectionContent>
  unload?(): void
  /** turns a link found inside this section into a book-level href */
  resolveHref?(href: string): string
}

export interface BookMeta {
  title: string
  author: string
  language?: string
}

export interface ReflowBook extends BookMeta {
  kind: 'reflow'
  format: BookFormat
  dir: 'ltr' | 'rtl'
  fixedLayout: boolean
  sections: ReflowSection[]
  toc: TocItem[]
  getCover(): Promise<Blob | null>
  resolve(href: string): Promise<ResolvedTarget | null>
  destroy(): void
}

export interface PdfBook extends BookMeta {
  kind: 'pdf'
  format: 'pdf'
  doc: PDFDocumentProxy
  numPages: number
  toc: TocItem[]
  getCover(): Promise<Blob | null>
  resolve(href: string): Promise<ResolvedTarget | null>
  destroy(): void
}

export type LoadedBook = ReflowBook | PdfBook
