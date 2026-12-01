import type { Annotation, Book, Bookmark } from './db'
import { saveFile } from './platform'

const pct = (p: number) => `${Math.max(1, Math.round(p * 100))}%`
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const slug = (s: string) => s.replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'book'

export function notesMarkdown(book: Book, annotations: Annotation[], bookmarks: Bookmark[]): string {
  const out: string[] = [`# ${book.title}`, '']
  if (book.author) out.push(`*${book.author}*`, '')
  out.push(`Exported from ReadEz on ${new Date().toLocaleDateString()}`, '')
  let chapter = ''
  if (annotations.length) out.push(`## Highlights & notes (${annotations.length})`, '')
  for (const a of annotations) {
    if (a.chapter && a.chapter !== chapter) {
      chapter = a.chapter
      out.push(`### ${chapter}`, '')
    }
    out.push(...a.text.split('\n').map((l) => `> ${l}`))
    out.push('', `— ${pct(a.percent)} · ${a.color}`)
    if (a.note) out.push('', `**Note:** ${a.note}`)
    out.push('')
  }
  if (bookmarks.length) {
    out.push(`## Bookmarks (${bookmarks.length})`, '')
    for (const b of bookmarks) out.push(`- ${pct(b.percent)}${b.chapter ? ` · ${b.chapter}` : ''} — ${b.snippet}`)
    out.push('')
  }
  return out.join('\n')
}

export async function exportMarkdown(book: Book, annotations: Annotation[], bookmarks: Bookmark[]) {
  const md = notesMarkdown(book, annotations, bookmarks)
  return saveFile(`${slug(book.title)}-notes.md`, new Blob([md], { type: 'text/markdown' }))
}

const HL: Record<string, string> = { yellow: '#ffd60066', green: '#34c75955', blue: '#4285f455', pink: '#ff5ca055' }

/** Opens a nicely typeset page of notes and the print dialog ("Save as PDF"). */
export function exportPrintable(book: Book, annotations: Annotation[], bookmarks: Bookmark[]) {
  const items = annotations
    .map(
      (a) => `<article><blockquote style="background:linear-gradient(transparent 55%, ${HL[a.color]} 55%)">${esc(a.text)}</blockquote>
      <div class="meta">${esc(a.chapter ?? '')} · ${pct(a.percent)}</div>${a.note ? `<p class="note">${esc(a.note)}</p>` : ''}</article>`,
    )
    .join('')
  const marks = bookmarks.map((b) => `<li><span>${pct(b.percent)}</span> ${esc(b.snippet)}</li>`).join('')
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(book.title)} — notes · ReadEz</title>
<style>
  @page { margin: 22mm 20mm; }
  body { font-family: 'Literata Variable', Georgia, serif; color: #1f1f1f; max-width: 680px; margin: 40px auto; padding: 0 24px; line-height: 1.55; }
  h1 { font-size: 30px; margin: 0; } .by { color: #666; margin: 4px 0 28px; font-style: italic; }
  h2 { font: 600 13px/1 system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #888; margin: 36px 0 14px; }
  article { break-inside: avoid; padding: 14px 0; border-top: 1px solid #eee; }
  blockquote { margin: 0; font-size: 17px; display: inline; }
  .meta { font: 12px system-ui, sans-serif; color: #999; margin-top: 8px; }
  .note { font: 14px/1.5 system-ui, sans-serif; background: #f6f6f4; border-radius: 8px; padding: 10px 12px; margin: 10px 0 0; }
  li { margin: 6px 0; } li span { color: #999; font: 12px system-ui; margin-right: 6px; }
</style></head><body>
<h1>${esc(book.title)}</h1><div class="by">${esc(book.author || '')}</div>
${annotations.length ? `<h2>Highlights &amp; notes</h2>${items}` : ''}
${bookmarks.length ? `<h2>Bookmarks</h2><ul>${marks}</ul>` : ''}
<script>window.onload = () => setTimeout(() => window.print(), 300)</script>
</body></html>`
  const w = window.open('', '_blank')
  if (!w) return false
  w.document.write(html)
  w.document.close()
  return true
}
