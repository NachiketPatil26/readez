import { type Book, db, uuid } from './db'
import { detectFormat, openBook } from './formats'

async function sha256(buf: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', buf)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Downscale a cover to keep the library light, and pick a tint colour from it. */
async function processCover(blob: Blob | null): Promise<{ cover?: Blob; tint?: string }> {
  if (!blob) return {}
  try {
    const bmp = await createImageBitmap(blob)
    const scale = Math.min(1, 600 / bmp.height)
    const w = Math.round(bmp.width * scale)
    const h = Math.round(bmp.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bmp, 0, 0, w, h)
    const px = ctx.getImageData(0, 0, w, h).data
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let i = 0; i < px.length; i += 4 * 37) {
      r += px[i]
      g += px[i + 1]
      b += px[i + 2]
      n++
    }
    const tint = `rgb(${Math.round(r / n)} ${Math.round(g / n)} ${Math.round(b / n)})`
    const cover = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.86))
    return { cover: cover ?? undefined, tint }
  } catch {
    return {}
  }
}

export type ImportResult = { book: Book; duplicate: boolean }

export async function importFile(file: File): Promise<ImportResult> {
  const format = await detectFormat(file)
  if (!format) throw new Error(`${file.name}: unsupported file type`)
  const buf = await file.arrayBuffer()
  const hash = await sha256(buf)
  const existing = await db.books.where('hash').equals(hash).first()
  if (existing && !existing.deleted) return { book: existing, duplicate: true }

  const loaded = await openBook(file, format)
  let coverInfo: { cover?: Blob; tint?: string } = {}
  try {
    coverInfo = await processCover(await loaded.getCover())
  } catch {
    /* no cover */
  }
  const now = Date.now()
  const book: Book = {
    id: existing?.id ?? uuid(),
    hash,
    title: loaded.title || file.name,
    author: loaded.author,
    format,
    fileName: file.name,
    size: file.size,
    ...coverInfo,
    shelves: existing?.shelves ?? [],
    addedAt: now,
    updatedAt: now,
    deleted: false,
  }
  loaded.destroy()
  await db.transaction('rw', db.books, db.files, async () => {
    await db.files.put({ hash, blob: new Blob([buf], { type: file.type || 'application/octet-stream' }) })
    await db.books.put(book)
  })
  return { book, duplicate: false }
}

export async function deleteBook(id: string) {
  const book = await db.books.get(id)
  if (!book) return
  await db.transaction('rw', [db.books, db.files, db.progress, db.bookmarks, db.annotations], async () => {
    await db.books.update(id, { deleted: true, updatedAt: Date.now(), cover: undefined })
    // the file plus any cached conversions (`<hash>#flow-…`)
    await db.files.where('hash').startsWith(book.hash).delete()
    await db.progress.delete(id)
    await db.bookmarks.where('bookId').equals(id).delete()
    await db.annotations.where('bookId').equals(id).delete()
  })
}

export async function loadBookFile(book: Book): Promise<File | null> {
  const f = await db.files.get(book.hash)
  if (!f) return null
  return new File([f.blob], book.fileName, { type: f.blob.type })
}
