import type { BookFormat } from '@/lib/db'
import type { LoadedBook } from './types'

export const ACCEPTED_EXTENSIONS = [
  '.epub', '.pdf', '.mobi', '.azw', '.azw3', '.kf8', '.prc', '.fb2', '.fbz', '.fb2.zip',
  '.cbz', '.txt', '.md', '.markdown', '.html', '.htm', '.xhtml', '.docx',
]

export const FORMAT_LABEL: Record<BookFormat, string> = {
  epub: 'EPUB', pdf: 'PDF', mobi: 'MOBI', azw3: 'AZW3', fb2: 'FB2', fbz: 'FB2',
  cbz: 'Comic', txt: 'Text', md: 'Markdown', html: 'HTML', docx: 'Word',
}

const bytes = async (file: Blob, start: number, end: number) =>
  new Uint8Array(await file.slice(start, end).arrayBuffer())

const ascii = (u: Uint8Array) => String.fromCharCode(...u)

/** Detects a book format from magic bytes first, then the extension. */
export async function detectFormat(file: File): Promise<BookFormat | null> {
  const name = file.name.toLowerCase()
  const head = await bytes(file, 0, 8)
  if (ascii(head.slice(0, 5)) === '%PDF-') return 'pdf'
  const isZip = head[0] === 0x50 && head[1] === 0x4b && head[2] === 0x03 && head[3] === 0x04
  if (isZip) {
    if (name.endsWith('.cbz')) return 'cbz'
    if (name.endsWith('.docx')) return 'docx'
    if (name.endsWith('.fbz') || name.endsWith('.fb2.zip')) return 'fbz'
    return 'epub'
  }
  const pdb = ascii(await bytes(file, 60, 68))
  if (pdb === 'BOOKMOBI') return name.endsWith('.azw3') || name.endsWith('.kf8') ? 'azw3' : 'mobi'
  if (name.endsWith('.fb2')) return 'fb2'
  const start = new TextDecoder().decode(await bytes(file, 0, 512))
  if (/<FictionBook/i.test(start)) return 'fb2'
  if (/\.(html?|xhtml)$/.test(name) || /^\s*(<!doctype html|<html)/i.test(start)) return 'html'
  if (/\.(md|markdown)$/.test(name)) return 'md'
  if (name.endsWith('.txt') || !/[\x00-\x08\x0e-\x1f]/.test(start)) return 'txt'
  return null
}

export async function openBook(file: File, format?: BookFormat): Promise<LoadedBook> {
  const fmt = format ?? (await detectFormat(file))
  if (!fmt) throw new Error('This file type is not supported.')
  switch (fmt) {
    case 'pdf': {
      const { loadPdfBook } = await import('./pdf')
      return loadPdfBook(file)
    }
    case 'txt':
    case 'md':
    case 'html':
    case 'docx': {
      const { loadTextBook } = await import('./text')
      return loadTextBook(file, fmt)
    }
    default: {
      const { loadFoliateBook } = await import('./foliate')
      return loadFoliateBook(file, fmt)
    }
  }
}
