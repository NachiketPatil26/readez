import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeftIcon,
  BookmarkIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ListIcon,
  LoaderCircleIcon,
  PauseIcon,
  ScanEyeIcon,
  SearchIcon,
  TypeIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ContentsPanel } from '@/components/reader/ContentsPanel'
import { DisplaySettings } from '@/components/reader/DisplaySettings'
import { FocusMenu } from '@/components/reader/FocusMenu'
import { QuoteCardDialog } from '@/components/reader/QuoteCardDialog'
import { FlipBook, type FlipBookHandle } from '@/components/reader/FlipBook'
import { type SearchHit, SearchPanel } from '@/components/reader/SearchPanel'
import { type SelectionInfo, SelectionPopover } from '@/components/reader/SelectionPopover'
import { useResolvedTheme, useThemeColors } from '@/components/theme-provider'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Slider } from '@/components/ui/slider'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { type Annotation, type AnnotationRange, type Book, type Bookmark, db, type HighlightColor, type Locator, uuid } from '@/lib/db'
import { exportMarkdown, exportPrintable } from '@/lib/export'
import { openBook } from '@/lib/formats'
import { type FlowBook, pdfHasText, pdfToFlowBook } from '@/lib/formats/pdf-reflow'
import type { TocItem } from '@/lib/formats/types'
import { useCustomFonts } from '@/lib/fonts'
import { loadBookFile } from '@/lib/library'
import { formatDuration, recordPage, recordTime, secondsPerPage } from '@/lib/stats'
import { sentenceAround } from '@/lib/vocab'
import type { PageBox, PageRef, ThemeColors } from '@/lib/reader/engine'
import { PdfEngine } from '@/lib/reader/pdf-engine'
import { computeXray, type XrayEntry } from '@/lib/reader/xray'
import { ReflowEngine } from '@/lib/reader/reflow-engine'
import { cn } from '@/lib/utils'
import { fontStack, useAppearance, useSettings } from '@/stores/settings'

type Engine = ReflowEngine | PdfEngine

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return v
}

interface LayoutState {
  key: string
  box: PageBox
  spread: boolean
  start: PageRef
}

function useStageSize(ref: React.RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let t = 0
    const ro = new ResizeObserver(([entry]) => {
      window.clearTimeout(t)
      const { width, height } = entry.contentRect
      t = window.setTimeout(() => setSize({ w: Math.floor(width), h: Math.floor(height) }), size ? 160 : 0)
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      window.clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref])
  return size
}

export function ReaderPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const settings = useAppearance()
  const resolved = useResolvedTheme()
  const themeColors = useThemeColors()
  const colors: ThemeColors = useMemo(
    () => ({ name: resolved, paper: themeColors.paper, ink: themeColors.ink, muted: themeColors.ink }),
    [resolved, themeColors.paper, themeColors.ink],
  )

  const [book, setBook] = useState<Book>()
  const [engine, setEngine] = useState<Engine | null>(null)
  const [error, setError] = useState<string>()
  const [layout, setLayout] = useState<LayoutState | null>(null)
  const [current, setCurrent] = useState<PageRef | null>(null)
  const [chrome, setChrome] = useState(true)
  const [panel, setPanel] = useState<null | 'contents' | 'search'>(null)
  const [contentsTab, setContentsTab] = useState('contents')
  const [searchSeed, setSearchSeed] = useState('')
  const [selection, setSelection] = useState<SelectionInfo | null>(null)
  const [noteFor, setNoteFor] = useState<{ annotationId?: string; text: string; note: string } | null>(null)
  const [scrub, setScrub] = useState<number | null>(null)
  const [tocVersion, setTocVersion] = useState(0)
  const [ready, setReady] = useState(false)
  const [autoTurn, setAutoTurn] = useState(false)
  const [focusY, setFocusY] = useState<number | null>(null)
  const [linkPreview, setLinkPreview] = useState<{ rect: DOMRect; text: string; note: boolean; go: () => void } | null>(null)
  const [xray, setXray] = useState<XrayEntry[] | null>(null)
  const [xrayBusy, setXrayBusy] = useState(false)
  const [quote, setQuote] = useState<string | null>(null)
  const [pdfView, setPdfView] = useState<'flow' | 'pages' | null>(null)
  const [preparing, setPreparing] = useState<number | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  const flip = useRef<FlipBookHandle>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const locator = useRef<Locator | null>(null)
  const savedRange = useRef<Range | null>(null)
  const stage = useStageSize(stageRef)

  // per-book appearance: tell the settings store which book is open
  useEffect(() => {
    // everything changed from the reader's Appearance panel applies to this book only
    useSettings.setState({ currentBook: id ?? null, scope: 'book' })
    return () => {
      useSettings.setState({ currentBook: null, scope: 'global' })
    }
  }, [id])
  useCustomFonts()

  // ---------- open the book ----------
  useEffect(() => {
    let alive = true
    let made: Engine | null = null
    ;(async () => {
      try {
        const b = await db.books.get(id!)
        if (!b || b.deleted) throw new Error('This book is no longer in your library.')
        setBook(b)
        const file = await loadBookFile(b)
        if (!file) throw new Error('The book file is missing on this device.')
        const loaded = await openBook(file, b.format)
        if (!alive) return loaded.destroy()
        const progress = await db.progress.get(b.id)
        locator.current = progress?.locator ?? null
        let source = loaded
        let flow: FlowBook | null = null
        if (loaded.kind === 'pdf') {
          // PDFs open as flowing text (EPUB-like) unless the reader chose original pages
          const view = b.pdfView ?? ((await pdfHasText(loaded)) ? 'flow' : 'pages')
          setPdfView(view)
          if (view === 'flow') {
            setPreparing(0)
            flow = await pdfToFlowBook(loaded, (done, total) => alive && setPreparing(done / total), {
              hash: b.hash,
              store: {
                get: (k) => db.files.get(k).then((f) => f?.blob),
                put: async (k, blob) => void (await db.files.put({ hash: k, blob })),
              },
            })
            if (!alive) return flow.destroy()
            setPreparing(null)
            source = flow
          }
        } else setPdfView(null)
        if (source.kind === 'pdf') {
          const e = new PdfEngine(source)
          await e.init()
          made = e
          // a position saved in flowing-text mode: fall back to the same percentage
          if (locator.current?.kind === 'reflow') {
            locator.current = { kind: 'page', page: Math.round((progress?.percent ?? 0) * (source.numPages - 1)) }
          }
        } else {
          const e = new ReflowEngine(source)
          made = e
          // a position saved on original PDF pages: jump to that page's marker in the text
          if (flow && locator.current?.kind === 'page') {
            const page = locator.current.page
            const section = flow.pageSection[page] ?? 0
            const offset = await e.anchorOffset(section, (d) => d.getElementById(flow!.markerId(page))).catch(() => 0)
            locator.current = { kind: 'reflow', section, offset }
          }
          void e.indexToc().then(() => {
            if (!alive) return
            setTocVersion((v) => v + 1)
            flip.current?.refresh()
          })
        }
        if (!alive) return made.destroy()
        setEngine(made)
        void db.books.update(b.id, { lastOpenedAt: Date.now() })
      } catch (e) {
        console.error(e)
        if (alive) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      alive = false
      made?.destroy()
      setEngine(null)
      setLayout(null)
      setReady(false)
      setPreparing(null)
    }
  }, [id, reloadKey])

  // ---------- page geometry ----------
  const typoNow = useMemo(
    () => ({
      fontStack: settings.font === 'publisher' ? null : fontStack(settings.font),
      fontSize: settings.fontSize,
      fontWeight: settings.fontWeight,
      lineHeight: settings.lineHeight,
      letterSpacing: settings.letterSpacing,
      wordSpacing: settings.wordSpacing,
      paragraphSpacing: settings.paragraphSpacing,
      paragraphIndent: settings.paragraphIndent,
      justify: settings.justify,
      hyphenate: settings.hyphenate,
      margin: settings.margin,
      overridePublisher: settings.overridePublisher,
      bionic: settings.bionic,
    }),
    [
      settings.font, settings.fontSize, settings.fontWeight, settings.lineHeight, settings.letterSpacing,
      settings.wordSpacing, settings.paragraphSpacing, settings.paragraphIndent, settings.justify,
      settings.hyphenate, settings.margin, settings.overridePublisher, settings.bionic,
    ],
  )
  // re-paginating is expensive: wait until slider drags settle
  const typo = useDebounced(typoNow, 220)

  const geometry = useMemo(() => {
    if (!stage || !engine) return null
    // small devices (phones in either orientation) read edge to edge
    const small = Math.min(stage.w, stage.h) < 600
    const padY = small ? 0 : 28
    const padX = small ? 0 : stage.w > 1100 ? 88 : 56
    const aw = stage.w - padX * 2
    const ah = stage.h - padY * 2
    const landscape = aw / ah > 1.18
    const wantsSpread =
      settings.layout === 'spread'
        ? aw > 560
        : settings.layout === 'auto'
          ? landscape && (aw >= 900 || (small && aw >= 640))
          : false
    const phone = small
    const aspect = engine instanceof PdfEngine ? engine.aspect : engine.fixedLayout ? 0.68 : 0.7
    let width: number
    let height: number
    if (engine instanceof ReflowEngine && !engine.fixedLayout) {
      height = ah
      // a single page never gets wider than a comfortable line length on big screens
      width = Math.min(wantsSpread ? aw / 2 : aw, phone ? aw : Math.round(Math.max(ah * 0.74, Math.min(aw, 640))))
      if (!phone) {
        // big monitors: keep ~70 characters per line and book-like proportions
        width = Math.min(width, 780)
        height = Math.min(ah, Math.round(width / 0.64))
      }
    } else {
      width = Math.min(wantsSpread ? aw / 2 : aw, ah * aspect)
      height = width / aspect
    }
    return { box: { width: Math.floor(width), height: Math.floor(height) }, spread: wantsSpread }
  }, [stage, engine, settings.layout])

  useEffect(() => {
    if (!engine || !geometry) return
    let alive = true
    ;(async () => {
      if (engine instanceof ReflowEngine) engine.configure(geometry.box, typo)
      else engine.configure(geometry.box, colors, settings.pdfRecolor)
      const loc = locator.current ?? (engine.kind === 'pdf' ? { kind: 'page' as const, page: 0 } : { kind: 'reflow' as const, section: 0, offset: 0 })
      const start = await engine.pageOf(loc).catch(() => ({ section: 0, page: 0 }))
      if (!alive) return
      setLayout({
        key: `${geometry.box.width}x${geometry.box.height}-${geometry.spread}-${JSON.stringify(typo)}-${settings.flipStyle}`,
        box: geometry.box,
        spread: geometry.spread,
        start,
      })
    })()
    return () => {
      alive = false
    }
    // colours handled separately (no re-layout needed)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, geometry, typo, settings.flipStyle])

  // PDF reading-mode recolour without re-layout
  const pdfColors = useDebounced(colors, 250)
  useEffect(() => {
    if (engine instanceof PdfEngine && geometry) {
      engine.configure(geometry.box, pdfColors, settings.pdfRecolor)
      flip.current?.refresh()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfColors, settings.pdfRecolor])

  // ---------- progress ----------
  const saveTimer = useRef(0)
  const onChange = useCallback(
    (ref: PageRef) => {
      if (!engine || !book) return
      setCurrent(ref)
      setSelection(null)
      const loc = engine.locatorOf(ref)
      locator.current = loc
      window.clearTimeout(saveTimer.current)
      saveTimer.current = window.setTimeout(() => {
        void db.progress.put({
          bookId: book.id,
          locator: loc,
          percent: engine.percentOf(ref),
          label: engine.chapterTitle(ref.section, ref.page),
          updatedAt: Date.now(),
        })
      }, 400)
    },
    [engine, book],
  )
  const firstChange = useRef(true)
  useEffect(() => {
    if (!current) return
    if (firstChange.current) {
      firstChange.current = false
      const t = window.setTimeout(() => setChrome(false), 4000)
      return () => window.clearTimeout(t)
    }
    setChrome(false)
  }, [current])

  // ---------- bookmarks & annotations ----------
  const bookmarks = useLiveQuery(
    async () => (book ? (await db.bookmarks.where('bookId').equals(book.id).toArray()).filter((b) => !b.deleted).sort((a, b) => a.percent - b.percent) : []),
    [book?.id],
  )
  const annotations = useLiveQuery(
    async () => (book ? (await db.annotations.where('bookId').equals(book.id).toArray()).filter((a) => !a.deleted).sort((a, b) => a.percent - b.percent) : []),
    [book?.id],
  )
  useEffect(() => {
    if (!engine || !annotations) return
    engine.setAnnotations(annotations)
    flip.current?.refresh()
  }, [engine, annotations])

  const visibleRefs = useMemo(() => {
    if (!current) return []
    if (!layout?.spread) return [current]
    return [current, { section: current.section, page: current.page + 1 }]
  }, [current, layout?.spread])

  const [markedIds, setMarkedIds] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    if (!engine || !bookmarks || !current) return
    ;(async () => {
      const hits: string[] = []
      for (const b of bookmarks) {
        if (b.locator.kind === 'reflow' && engine.pageCount(b.locator.section) === undefined) continue
        const ref = await engine.pageOf(b.locator)
        if (visibleRefs.some((v) => v.section === ref.section && v.page === ref.page)) hits.push(b.id)
      }
      if (alive) setMarkedIds(hits)
    })()
    return () => {
      alive = false
    }
  }, [engine, bookmarks, current, visibleRefs])

  const toggleBookmark = async () => {
    if (!engine || !book || !current) return
    const now = Date.now()
    if (markedIds.length) {
      await Promise.all(markedIds.map((bid) => db.bookmarks.update(bid, { deleted: true, updatedAt: now })))
      toast('Bookmark removed')
      return
    }
    const snippet =
      engine instanceof ReflowEngine
        ? engine.snippetOf(current)
        : (await engine.pageText(current.page).catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 120)
    const bm: Bookmark = {
      id: uuid(),
      bookId: book.id,
      locator: engine.locatorOf(current),
      percent: engine.percentOf(current),
      snippet,
      chapter: engine.chapterTitle(current.section, current.page),
      createdAt: now,
      updatedAt: now,
    }
    await db.bookmarks.add(bm)
    toast('Page bookmarked')
  }

  // ---------- navigation ----------
  const goToLocator = useCallback(
    async (loc: Locator) => {
      if (!engine) return
      const ref = await engine.pageOf(loc)
      await flip.current?.goTo(ref)
    },
    [engine],
  )

  const openToc = async (item: TocItem) => {
    if (!engine) return
    setPanel(null)
    const target = await engine.book.resolve(item.href)
    if (!target) return
    if (engine instanceof PdfEngine) return void flip.current?.goTo({ section: 0, page: target.index })
    const offset = target.anchor ? await engine.anchorOffset(target.index, target.anchor as (d: Document) => Element | null) : 0
    await goToLocator({ kind: 'reflow', section: target.index, offset })
  }

  const onLinkClick = async (href: string, section: number, rect: DOMRect) => {
    if (/^(https?:|mailto:)/i.test(href)) {
      window.open(href, '_blank', 'noopener')
      return
    }
    if (!(engine instanceof ReflowEngine)) return
    const resolvedHref = engine.book.sections[section]?.resolveHref?.(href) ?? href
    const target = await engine.book.resolve(resolvedHref)
    if (!target) return
    const anchor = target.anchor as ((d: Document) => Element | null) | undefined
    const go = async () => {
      setLinkPreview(null)
      const offset = anchor ? await engine.anchorOffset(target.index, anchor) : 0
      await goToLocator({ kind: 'reflow', section: target.index, offset })
    }
    const preview = await engine.anchorPreview(target.index, anchor).catch(() => null)
    if (preview) setLinkPreview({ rect, text: preview.text, note: preview.note, go })
    else await go()
  }

  const buildXray = async () => {
    if (!engine || xrayBusy) return
    setXrayBusy(true)
    try {
      const texts: string[] = []
      if (engine instanceof PdfEngine) for (let i = 0; i < engine.book.numPages; i++) texts.push(await engine.pageText(i))
      else for (let i = 0; i < engine.sectionCount; i++) texts.push(await engine.sectionText(i))
      setXray(computeXray(texts))
    } finally {
      setXrayBusy(false)
    }
  }

  // ---------- reading stats ----------
  const lastActive = useRef(Date.now())
  const [spp, setSpp] = useState(75) // personal seconds per page
  useEffect(() => {
    void secondsPerPage().then(setSpp)
  }, [book?.id])
  useEffect(() => {
    const mark = () => (lastActive.current = Date.now())
    window.addEventListener('pointerdown', mark)
    window.addEventListener('keydown', mark)
    window.addEventListener('wheel', mark)
    return () => {
      window.removeEventListener('pointerdown', mark)
      window.removeEventListener('keydown', mark)
      window.removeEventListener('wheel', mark)
    }
  }, [])
  useEffect(() => {
    if (!book) return
    // count time only while the book is visible and you've interacted in the last 3 minutes
    const TICK = 15
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible' && (Date.now() - lastActive.current < 180_000 || autoTurn)) void recordTime(book.id, TICK)
    }, TICK * 1000)
    return () => window.clearInterval(t)
  }, [book, autoTurn])
  const lastPageKey = useRef('')
  useEffect(() => {
    if (!book || !current) return
    const k = `${current.section}:${current.page}`
    if (lastPageKey.current && lastPageKey.current !== k) {
      lastActive.current = Date.now()
      void recordPage(book.id)
    }
    lastPageKey.current = k
  }, [book, current])
  // reaching the last page marks the book finished
  useEffect(() => {
    if (!book || !current || !engine || book.finished) return
    if (engine.percentOf(current) >= 0.995) {
      void db.books.update(book.id, { finished: true, finishedAt: Date.now(), updatedAt: Date.now() })
      setBook({ ...book, finished: true })
      toast.success('Finished! 🎉', { description: `Nice work on “${book.title}”.` })
    }
  }, [book, current, engine])
  // estimate pages left in the book from how much of the book one page covers
  const pageShare = useRef<{ last: number; avg: number }>({ last: -1, avg: 0 })
  useEffect(() => {
    if (!current || !engine) return
    const p = engine.percentOf(current)
    const ps = pageShare.current
    const d = p - ps.last
    if (ps.last >= 0 && d > 0 && d < 0.05) ps.avg = ps.avg ? ps.avg * 0.8 + d * 0.2 : d
    ps.last = p
  }, [current, engine])

  // ---------- focus: auto page turn & line focus ----------
  const blocked = panel !== null || !!noteFor || !!selection
  useEffect(() => {
    if (!autoTurn || blocked || !ready) return
    const t = window.setInterval(() => flip.current?.next(), settings.autoTurnSeconds * 1000)
    return () => window.clearInterval(t)
  }, [autoTurn, blocked, ready, settings.autoTurnSeconds, current])

  const lineBand = Math.round(
    settings.lineFocusLines * (engine instanceof PdfEngine ? 20 : settings.fontSize * settings.lineHeight) + 8,
  )
  useEffect(() => {
    if (!settings.lineFocus) return
    const onMove = (e: PointerEvent) => {
      if (stageRef.current?.contains(e.target as Node)) setFocusY(e.clientY)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onMove)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onMove)
    }
  }, [settings.lineFocus])

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // don't steal keys from inputs, sliders, toggles or open panels/menus
      if (
        (e.target as HTMLElement).closest(
          'input, textarea, select, [contenteditable="true"], [role="slider"], [role="radio"], [role="tab"], [role="menu"], [role="dialog"], [data-slot="popover-content"], [data-slot="toggle-group"]',
        )
      )
        return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        setPanel('search')
        return
      }
      if (panel || noteFor) return
      if (settings.lineFocus && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault()
        const step = lineBand / Math.max(1, settings.lineFocusLines)
        setFocusY((y) => (y ?? window.innerHeight / 2) + (e.key === 'ArrowDown' ? step : -step))
        return
      }
      if (['ArrowRight', 'PageDown', ' '].includes(e.key)) {
        e.preventDefault()
        flip.current?.next()
      } else if (['ArrowLeft', 'PageUp'].includes(e.key)) {
        e.preventDefault()
        flip.current?.prev()
      } else if (e.key === 'Escape') {
        if (selection) setSelection(null)
        else setChrome((c) => !c)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [panel, noteFor, selection, settings.lineFocus, settings.lineFocusLines, lineBand])

  // ---------- text selection → highlight / dictionary ----------
  useEffect(() => {
    let t = 0
    const check = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        const sel = window.getSelection()
        if (!sel || sel.isCollapsed || !sel.rangeCount) return
        const range = sel.getRangeAt(0)
        const host = range.commonAncestorContainer
        const el = host.nodeType === 1 ? (host as Element) : host.parentElement
        if (!el || !stageRef.current?.contains(el)) return
        const text = sel.toString().trim()
        if (!text) return
        const r = range.getBoundingClientRect()
        savedRange.current = range.cloneRange()
        setSelection({ text, context: sentenceAround(range), rect: { left: r.left, top: r.top, width: r.width, height: r.height } })
      }, 280)
    }
    document.addEventListener('selectionchange', check)
    return () => {
      document.removeEventListener('selectionchange', check)
      window.clearTimeout(t)
    }
  }, [])

  const rangeToAnnotation = (range: Range): { range: AnnotationRange; section: number; page: number } | null => {
    const startEl = (range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement)?.closest('.reader-page') as HTMLElement | null
    if (!startEl) return null
    if (engine instanceof ReflowEngine) {
      const section = Number(startEl.dataset.section)
      const start = ReflowEngine.offsetInPage(startEl, range.startContainer, range.startOffset)
      if (start === null) return null
      const endEl = (range.endContainer.nodeType === 1 ? (range.endContainer as Element) : range.endContainer.parentElement)?.closest('.reader-page') as HTMLElement | null
      const end =
        endEl && Number(endEl.dataset.section) === section
          ? (ReflowEngine.offsetInPage(endEl, range.endContainer, range.endOffset) ?? start + range.toString().length)
          : start + range.toString().length
      return { range: { kind: 'reflow', section, start, end }, section, page: Number(startEl.dataset.page ?? 0) }
    }
    const holder = startEl.querySelector('.pdf-page')
    if (!holder) return null
    const hr = holder.getBoundingClientRect()
    const rects = Array.from(range.getClientRects())
      .filter((r) => r.width > 1 && r.height > 1)
      .map((r) => [(r.left - hr.left) / hr.width, (r.top - hr.top) / hr.height, r.width / hr.width, r.height / hr.height] as [number, number, number, number])
    const page = Number(startEl.dataset.page)
    return { range: { kind: 'page', page, rects }, section: 0, page }
  }

  const createHighlight = async (color: HighlightColor, note?: string) => {
    if (!engine || !book) return
    if (selection?.annotationId) {
      await db.annotations.update(selection.annotationId, { color, updatedAt: Date.now() })
      setSelection(null)
      return
    }
    const range = savedRange.current
    if (!range) return
    const info = rangeToAnnotation(range)
    if (!info) return
    const now = Date.now()
    const ref = { section: info.section, page: info.page }
    await db.annotations.add({
      id: uuid(),
      bookId: book.id,
      range: info.range,
      text: range.toString().trim(),
      note,
      color,
      percent: engine.percentOf(ref),
      chapter: engine.chapterTitle(ref.section, ref.page),
      createdAt: now,
      updatedAt: now,
    })
    window.getSelection()?.removeAllRanges()
    setSelection(null)
  }

  const onAnnotationClick = (aid: string, rect: DOMRect) => {
    const a = annotations?.find((x) => x.id === aid)
    if (!a) return
    setSelection({ text: a.text, annotationId: a.id, color: a.color, rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } })
  }

  const jumpToAnnotation = async (a: Annotation) => {
    setPanel(null)
    if (a.range.kind === 'page') return void flip.current?.goTo({ section: 0, page: a.range.page })
    await goToLocator({ kind: 'reflow', section: a.range.section, offset: a.range.start })
  }

  // ---------- search ----------
  const search = useCallback(
    async (query: string, onHits: (h: SearchHit[]) => void, signal: AbortSignal) => {
      if (!engine) return
      const q = query.toLowerCase()
      let total = 0
      const count = engine instanceof PdfEngine ? engine.book.numPages : engine.sectionCount
      for (let i = 0; i < count && total < 300; i++) {
        if (signal.aborted) return
        const text = engine instanceof PdfEngine ? await engine.pageText(i) : await engine.sectionText(i)
        const lower = text.toLowerCase()
        const hits: SearchHit[] = []
        for (let at = lower.indexOf(q); at >= 0 && total < 300; at = lower.indexOf(q, at + q.length)) {
          total++
          hits.push({
            key: `${i}:${at}`,
            section: i,
            start: at,
            end: at + q.length,
            before: text.slice(Math.max(0, at - 50), at).replace(/\s+/g, ' ').trimStart(),
            match: text.slice(at, at + q.length),
            after: text.slice(at + q.length, at + q.length + 70).replace(/\s+/g, ' '),
            chapter: engine instanceof PdfEngine ? `Page ${i + 1}` : engine.chapterTitle(i),
          })
        }
        if (hits.length) onHits(hits)
        if (i % 8 === 7) await new Promise((r) => setTimeout(r))
      }
    },
    [engine],
  )

  const pickHit = async (h: SearchHit) => {
    if (!engine) return
    if (engine instanceof PdfEngine) {
      setPanel(null)
      return void flip.current?.goTo({ section: 0, page: h.section })
    }
    engine.markSearch(h.section, h.start, h.end)
    setPanel(null)
    await goToLocator({ kind: 'reflow', section: h.section, offset: h.start })
    flip.current?.refresh()
  }

  // ---------- derived labels ----------
  const percent = current && engine ? engine.percentOf(current) : 0
  const chapter = useMemo(
    () => (current && engine ? engine.chapterTitle(current.section, current.page) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [current, engine, tocVersion],
  )
  const pagesLeft = current && engine instanceof ReflowEngine ? (engine.pageCount(current.section) ?? 1) - current.page - (layout?.spread ? 2 : 1) : 0
  const step = layout?.spread ? 2 : 1
  const bookPagesLeft =
    engine instanceof PdfEngine && current
      ? engine.book.numPages - current.page - 1
      : pageShare.current.avg > 0
        ? (1 - percent) / pageShare.current.avg
        : null
  const positionLabel =
    engine instanceof PdfEngine && current
      ? `Page ${current.page + 1} of ${engine.book.numPages}`
      : `${Math.round(percent * 100)}%${pagesLeft > 0 ? ` · ${formatDuration((pagesLeft * spp) / step)} left in chapter` : ''}`
  const bookLeftLabel = bookPagesLeft !== null && bookPagesLeft > 0 ? `${formatDuration((bookPagesLeft * spp) / step)} left in book` : ''

  const bookWidth = layout ? (layout.spread ? layout.box.width * 2 : layout.box.width) : 0
  const showArrows = !!stage && stage.w - bookWidth > 120
  const bookmarked = markedIds.length > 0

  // ---------- render ----------
  return (
    <div className="fixed inset-0 flex flex-col overflow-hidden bg-[var(--desk)] text-foreground select-none">
      {/* top bar */}
      <header
        className={cn(
          'safe-top glass-bar absolute inset-x-0 top-0 z-40 transition-transform duration-300',
          chrome || !ready ? 'translate-y-0' : '-translate-y-full',
        )}
      >
        <div className="flex h-14 items-center gap-1 px-2 sm:px-3">
          <Button variant="ghost" size="icon" onClick={() => navigate('/')} aria-label="Back to library">
            <ArrowLeftIcon />
          </Button>
          <div className="min-w-0 flex-1 px-1">
            <div className="truncate text-sm font-medium">{book?.title ?? ''}</div>
            <div className="truncate text-xs text-muted-foreground">{chapter && chapter !== book?.title ? chapter : book?.author}</div>
          </div>
          <IconButton label="Search" onClick={() => setPanel('search')}>
            <SearchIcon />
          </IconButton>
          <IconButton
            label="Contents"
            onClick={() => {
              setContentsTab('contents')
              setPanel('contents')
            }}
          >
            <ListIcon />
          </IconButton>
          <Popover>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Focus modes" className={cn((autoTurn || settings.lineFocus || settings.bionic) && 'text-primary')}>
                    <ScanEyeIcon />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>Focus</TooltipContent>
            </Tooltip>
            <PopoverContent align="end" collisionPadding={8} className="w-[min(340px,calc(100vw-16px))] p-4">
              <FocusMenu kind={engine instanceof PdfEngine ? 'pdf' : engine?.fixedLayout ? 'fixed' : 'reflow'} autoTurn={autoTurn} onAutoTurn={setAutoTurn} />
            </PopoverContent>
          </Popover>
          <Popover>
            <Tooltip>
              <TooltipTrigger asChild>
                <PopoverTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label="Display settings">
                    <TypeIcon />
                  </Button>
                </PopoverTrigger>
              </TooltipTrigger>
              <TooltipContent>Display</TooltipContent>
            </Tooltip>
            <PopoverContent align="end" collisionPadding={8} className="w-[min(380px,calc(100vw-16px))] p-4">
              <DisplaySettings
                kind={engine instanceof PdfEngine ? 'pdf' : engine?.fixedLayout ? 'fixed' : 'reflow'}
                pdfView={pdfView}
                bookTitle={book?.title}
                onPdfView={async (v) => {
                  if (!book || v === pdfView) return
                  // remember the position in a form both views understand
                  if (current && engine) {
                    await db.progress.put({
                      bookId: book.id,
                      locator: engine.locatorOf(current),
                      percent: engine.percentOf(current),
                      updatedAt: Date.now(),
                    })
                    locator.current = engine.locatorOf(current)
                  }
                  await db.books.update(book.id, { pdfView: v })
                  setBook({ ...book, pdfView: v })
                  setReloadKey((k) => k + 1)
                }}
              />
            </PopoverContent>
          </Popover>
          <IconButton label={bookmarked ? 'Remove bookmark' : 'Bookmark this page'} onClick={toggleBookmark}>
            <BookmarkIcon className={cn(bookmarked && 'fill-primary text-primary')} />
          </IconButton>
        </div>
      </header>

      {/* desk / stage */}
      <div
        ref={stageRef}
        onClick={(e) => {
          // clicking the empty desk around the book shows / hides the toolbars
          if (e.target === e.currentTarget) setChrome((c) => !c)
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse' && e.clientY < 64 && !chrome) setChrome(true)
        }}
        className="relative flex min-h-0 flex-1 items-center justify-center"
        style={{ filter: settings.brightness < 1 ? `brightness(${settings.brightness})` : undefined }}
      >
        {error ? (
          <div className="max-w-sm px-6 text-center">
            <div className="text-xl font-semibold">Couldn't open this book</div>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
            <Button className="mt-6" variant="outline" onClick={() => navigate('/')}>
              Back to library
            </Button>
          </div>
        ) : engine && layout ? (
          <div className="relative" style={{ width: bookWidth, height: layout.box.height }}>
            <div
              className={cn('absolute inset-0 rounded-[3px] transition-opacity duration-300', ready ? 'opacity-100' : 'opacity-0')}
              style={{ boxShadow: stage && stage.w >= 640 ? '0 2px 6px rgb(0 0 0 / .08), 0 18px 50px -12px rgb(0 0 0 / .35)' : undefined }}
            >
              <FlipBook
                key={layout.key}
                ref={flip}
                engine={engine}
                box={layout.box}
                spread={layout.spread}
                mode={settings.flipStyle}
                speed={settings.flipSpeed}
                start={layout.start}
                onChange={onChange}
                onTapCenter={() => setChrome((c) => !c)}
                onLinkClick={onLinkClick}
                onAnnotationClick={onAnnotationClick}
                onPinch={(dir) => {
                  // pinch changes the text size of reflowable books
                  if (engine instanceof ReflowEngine && !engine.fixedLayout) {
                    const size = Math.min(40, Math.max(12, settings.fontSize + dir))
                    if (size !== settings.fontSize) {
                      useSettings.getState().set({ fontSize: size })
                      toast(`Text size ${size}`, { id: 'pinch-size', duration: 900 })
                    }
                  }
                }}
                onReady={() => setReady(true)}
              />
            </div>
            {/* bookmark ribbon */}
            <button
              onClick={toggleBookmark}
              aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark this page'}
              className={cn(
                'absolute top-0 right-4 z-10 transition-all duration-200 sm:right-6',
                bookmarked ? 'opacity-100' : chrome ? 'opacity-60 hover:opacity-100' : 'pointer-events-none opacity-0',
              )}
            >
              <svg width="22" height="34" viewBox="0 0 22 34" className="drop-shadow-sm">
                <path
                  d="M0 0h22v32l-11-7-11 7z"
                  fill={bookmarked ? 'var(--primary)' : 'transparent'}
                  stroke={bookmarked ? 'none' : 'var(--muted-foreground)'}
                  strokeWidth="1.5"
                />
              </svg>
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
            <LoaderCircleIcon className="size-6 animate-spin" />
            {preparing !== null ? `Converting PDF to flowing text… ${Math.round(preparing * 100)}%` : 'Opening book…'}
          </div>
        )}

        {showArrows && ready && (
          <>
            <button
              className="glass-chip absolute top-1/2 left-3 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground opacity-70 transition hover:text-foreground hover:opacity-100"
              onClick={() => flip.current?.prev()}
              aria-label="Previous page"
            >
              <ChevronLeftIcon className="size-6" />
            </button>
            <button
              className="glass-chip absolute top-1/2 right-3 grid size-11 -translate-y-1/2 place-items-center rounded-full text-muted-foreground opacity-70 transition hover:text-foreground hover:opacity-100"
              onClick={() => flip.current?.next()}
              aria-label="Next page"
            >
              <ChevronRightIcon className="size-6" />
            </button>
          </>
        )}
      </div>

      {/* bottom bar */}
      <footer
        className={cn(
          'safe-bottom glass-bar absolute inset-x-0 bottom-0 z-40 transition-transform duration-300',
          chrome || !ready ? 'translate-y-0' : 'translate-y-full',
        )}
      >
        <div className="mx-auto flex max-w-3xl flex-col gap-2 px-5 pt-3 pb-3">
          <Slider
            value={[scrub ?? percent * 1000]}
            min={0}
            max={1000}
            step={1}
            onValueChange={([v]) => setScrub(v)}
            onValueCommit={async ([v]) => {
              if (engine) {
                const ref = await engine.pageAtPercent(v / 1000)
                await flip.current?.goTo(ref)
              }
              setScrub(null)
            }}
            aria-label="Position in book"
          />
          <div className="flex justify-between gap-4 font-mono text-[0.7rem] whitespace-nowrap text-muted-foreground tabular-nums">
            <span className="shrink-0">{scrub !== null ? `${Math.round(scrub / 10)}%` : positionLabel}</span>
            <span className="hidden min-w-0 truncate sm:block">{bookLeftLabel || chapter}</span>
          </div>
        </div>
      </footer>

      {/* line focus ruler */}
      {settings.lineFocus && ready && (
        <div
          className="line-focus"
          style={{ top: (focusY ?? (stage ? stage.h / 2 : 400)) - lineBand / 2, height: lineBand }}
        />
      )}

      {/* auto page turn indicator */}
      {autoTurn && (
        <button
          onClick={() => setAutoTurn(false)}
          className="glass fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full px-3.5 py-1.5 text-xs"
        >
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex size-2 rounded-full bg-primary" />
          </span>
          Auto-turning every {settings.autoTurnSeconds}s
          <PauseIcon className="size-3.5" />
        </button>
      )}

      {/* night light */}
      {settings.nightLight > 0 && <div className="night-light" style={{ opacity: settings.nightLight }} />}

      {/* contents / search */}
      <Sheet open={panel !== null} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent side="left" className="w-full gap-0 p-0 select-text sm:max-w-sm">
          <SheetHeader className="px-4 pt-4 pb-3">
            <SheetTitle className="truncate pr-8 text-lg">{panel === 'search' ? 'Search' : book?.title}</SheetTitle>
          </SheetHeader>
          {panel === 'search' ? (
            <SearchPanel initial={searchSeed} search={search} onPick={pickHit} />
          ) : (
            <ContentsPanel
              toc={engine?.book.toc ?? []}
              currentChapter={chapter}
              bookmarks={bookmarks ?? []}
              annotations={annotations ?? []}
              tab={contentsTab}
              onTab={setContentsTab}
              onToc={openToc}
              onBookmark={(b) => {
                setPanel(null)
                void goToLocator(b.locator)
              }}
              onDeleteBookmark={(b) => void db.bookmarks.update(b.id, { deleted: true, updatedAt: Date.now() })}
              onAnnotation={jumpToAnnotation}
              onDeleteAnnotation={(a) => void db.annotations.update(a.id, { deleted: true, updatedAt: Date.now() })}
              onExport={async (format) => {
                if (!book) return
                if (format === 'md') {
                  if (await exportMarkdown(book, annotations ?? [], bookmarks ?? [])) toast.success('Notes exported')
                } else if (!exportPrintable(book, annotations ?? [], bookmarks ?? [])) toast.error('Allow pop-ups to print your notes')
              }}
              xray={xray}
              xrayBusy={xrayBusy}
              onBuildXray={buildXray}
              onXrayTerm={(term) => {
                setSearchSeed(term)
                setPanel('search')
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      <SelectionPopover
        selection={selection}
        book={book ? { id: book.id, title: book.title } : undefined}
        onQuote={(text) => {
          setQuote(text)
          setSelection(null)
        }}
        onClose={() => setSelection(null)}
        onHighlight={(c) => void createHighlight(c)}
        onDelete={() => {
          if (selection?.annotationId) void db.annotations.update(selection.annotationId, { deleted: true, updatedAt: Date.now() })
          setSelection(null)
        }}
        onNote={() => {
          if (!selection) return
          const a = selection.annotationId ? annotations?.find((x) => x.id === selection.annotationId) : undefined
          setNoteFor({ annotationId: selection.annotationId, text: selection.text, note: a?.note ?? '' })
        }}
        onSearch={(text) => {
          setSearchSeed(text)
          setSelection(null)
          setPanel('search')
        }}
      />

      <Popover open={!!linkPreview} onOpenChange={(o) => !o && setLinkPreview(null)}>
        {linkPreview && (
          <PopoverAnchor asChild>
            <div
              className="pointer-events-none fixed"
              style={{ left: linkPreview.rect.left, top: linkPreview.rect.top, width: linkPreview.rect.width, height: linkPreview.rect.height }}
            />
          </PopoverAnchor>
        )}
        <PopoverContent side="bottom" sideOffset={8} collisionPadding={12} className="w-[min(380px,calc(100vw-24px))] select-text">
          <div className="text-xs font-medium tracking-wide text-primary uppercase">{linkPreview?.note ? 'Note' : 'Linked passage'}</div>
          <p className="mt-2 max-h-60 overflow-y-auto text-sm leading-relaxed">{linkPreview?.text}</p>
          <div className="mt-3 flex justify-end">
            <Button size="sm" variant="outline" onClick={() => void linkPreview?.go()}>
              Go to {linkPreview?.note ? 'note' : 'passage'}
            </Button>
          </div>
        </PopoverContent>
      </Popover>

      <QuoteCardDialog open={!!quote} onClose={() => setQuote(null)} text={quote ?? ''} title={book?.title ?? ''} author={book?.author ?? ''} />

      <Dialog open={!!noteFor} onOpenChange={(o) => !o && setNoteFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Note</DialogTitle>
          </DialogHeader>
          <blockquote className="line-clamp-4 border-l-2 border-primary/60 pl-3 text-sm text-muted-foreground">{noteFor?.text}</blockquote>
          <Textarea
            autoFocus
            rows={4}
            placeholder="Write a note…"
            value={noteFor?.note ?? ''}
            onChange={(e) => setNoteFor((n) => (n ? { ...n, note: e.target.value } : n))}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setNoteFor(null)}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (!noteFor) return
                if (noteFor.annotationId) await db.annotations.update(noteFor.annotationId, { note: noteFor.note, updatedAt: Date.now() })
                else await createHighlight('yellow', noteFor.note)
                setNoteFor(null)
                setSelection(null)
              }}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function IconButton({ label, onClick, children }: { label: string; onClick(): void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" onClick={onClick} aria-label={label}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}
