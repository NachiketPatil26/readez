import Dexie, { type EntityTable } from 'dexie'

/**
 * Local library database (IndexedDB) in the browser. Works the same on
 * macOS / Windows / Linux / iOS / Android and in a plain browser.
 *
 * Every user-data row carries `id` (uuid), `updatedAt` and `deleted` so it can be
 * mirrored to a cloud backend later (cross-device sync).
 */

export type BookFormat = 'epub' | 'pdf' | 'mobi' | 'azw3' | 'fb2' | 'fbz' | 'cbz' | 'txt' | 'md' | 'html' | 'docx'

export interface Book {
  id: string
  hash: string
  title: string
  author: string
  format: BookFormat
  fileName: string
  size: number
  cover?: Blob
  /** dominant cover colour for placeholders */
  tint?: string
  shelves: string[]
  addedAt: number
  lastOpenedAt?: number
  finished?: boolean
  finishedAt?: number
  series?: string
  seriesIndex?: number
  tags?: string[]
  rating?: number // 0..5
  review?: string
  description?: string
  /** PDFs: reflowed text (EPUB-like) or the original pages */
  pdfView?: 'flow' | 'pages'
  updatedAt: number
  deleted?: boolean
}

/** A position in a book. Reflowable: section + character offset. Fixed: page. */
export type Locator =
  | { kind: 'reflow'; section: number; offset: number }
  | { kind: 'page'; page: number }

export interface Progress {
  bookId: string
  locator: Locator
  /** 0..1 through the whole book */
  percent: number
  label?: string
  updatedAt: number
}

export interface Bookmark {
  id: string
  bookId: string
  locator: Locator
  percent: number
  snippet: string
  chapter?: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink'

export type AnnotationRange =
  | { kind: 'reflow'; section: number; start: number; end: number }
  /** rects normalised 0..1 to the page box */
  | { kind: 'page'; page: number; rects: [number, number, number, number][] }

export interface Annotation {
  id: string
  bookId: string
  range: AnnotationRange
  text: string
  note?: string
  color: HighlightColor
  percent: number
  chapter?: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export interface Shelf {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  deleted?: boolean
}

export interface VocabWord {
  id: string
  word: string
  definition: string
  pos?: string
  context?: string
  bookId?: string
  bookTitle?: string
  createdAt: number
  /** spaced repetition (SM-2 lite) */
  due: number
  interval: number // days
  ease: number
  reps: number
  updatedAt: number
  deleted?: boolean
}

/** One row per day per book. */
export interface ReadingDay {
  key: string // `${date}|${bookId}`
  date: string // YYYY-MM-DD (local)
  bookId: string
  seconds: number
  pages: number
  /** characters read, for personal reading speed */
  chars: number
}

export interface CustomFont {
  id: string
  name: string
  blob: Blob
  addedAt: number
}

/** Small key/value rows (e.g. settings snapshot carried inside backups). */
export interface MetaRow {
  key: string
  value: unknown
}

export interface StoredFile {
  hash: string
  blob: Blob
}

export const db = new Dexie('folio') as Dexie & {
  books: EntityTable<Book, 'id'>
  files: EntityTable<StoredFile, 'hash'>
  progress: EntityTable<Progress, 'bookId'>
  bookmarks: EntityTable<Bookmark, 'id'>
  annotations: EntityTable<Annotation, 'id'>
  shelves: EntityTable<Shelf, 'id'>
  vocab: EntityTable<VocabWord, 'id'>
  days: EntityTable<ReadingDay, 'key'>
  fonts: EntityTable<CustomFont, 'id'>
  meta: EntityTable<MetaRow, 'key'>
}

db.version(1).stores({
  books: 'id, &hash, title, author, addedAt, lastOpenedAt, updatedAt',
  files: 'hash',
  progress: 'bookId, updatedAt',
  bookmarks: 'id, bookId, updatedAt',
  annotations: 'id, bookId, updatedAt',
  shelves: 'id, name, updatedAt',
})

db.version(2).stores({
  vocab: 'id, word, due, bookId, createdAt',
  days: 'key, date, bookId',
  fonts: 'id, name',
})

db.version(3).stores({
  meta: 'key',
})

export const uuid = () => crypto.randomUUID()

// Ask the browser/webview not to evict our data under storage pressure.
if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {})
}
