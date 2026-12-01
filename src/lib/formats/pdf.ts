import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { PdfBook, TocItem } from './types'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

const asset = (p: string) => new URL(`${import.meta.env.BASE_URL}pdfjs/${p}`, location.href).href

export async function loadPdfBook(file: File): Promise<PdfBook> {
  const data = new Uint8Array(await file.arrayBuffer())
  const task = pdfjs.getDocument({
    data,
    cMapUrl: asset('cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: asset('standard_fonts/'),
    wasmUrl: asset('wasm/'),
  })
  const doc = await task.promise

  let title = file.name.replace(/\.pdf$/i, '')
  let author = ''
  try {
    const { info } = (await doc.getMetadata()) as { info: Record<string, string> }
    if (info?.Title?.trim() && !/^(untitled|microsoft word)/i.test(info.Title)) title = info.Title.trim()
    if (info?.Author?.trim()) author = info.Author.trim()
  } catch {
    /* no metadata */
  }

  // outline → TOC whose href is the page index
  const toc: TocItem[] = []
  try {
    const outline = await doc.getOutline()
    const walk = async (items: typeof outline): Promise<TocItem[]> => {
      const res: TocItem[] = []
      for (const item of items ?? []) {
        let page = -1
        try {
          const dest = typeof item.dest === 'string' ? await doc.getDestination(item.dest) : item.dest
          if (dest?.[0]) {
            page = typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0])
          }
        } catch {
          /* unresolved */
        }
        res.push({
          label: item.title,
          href: String(page),
          subitems: item.items?.length ? await walk(item.items) : undefined,
        })
      }
      return res
    }
    toc.push(...(await walk(outline)))
  } catch {
    /* no outline */
  }

  return {
    kind: 'pdf',
    format: 'pdf',
    doc,
    numPages: doc.numPages,
    title,
    author,
    toc,
    async getCover() {
      const page = await doc.getPage(1)
      const vp = page.getViewport({ scale: 1 })
      const scale = 480 / vp.width
      const viewport = page.getViewport({ scale })
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(viewport.width)
      canvas.height = Math.round(viewport.height)
      await page.render({ canvas, viewport }).promise
      return new Promise((r) => canvas.toBlob((b) => r(b), 'image/jpeg', 0.85))
    },
    async resolve(href) {
      const index = Number(href)
      return index >= 0 ? { index } : null
    },
    destroy: () => void task.destroy(),
  }
}
