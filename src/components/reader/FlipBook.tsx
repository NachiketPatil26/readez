import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { PageFlip } from 'page-flip/dist/js/page-flip.module.js'
import type { PageBox, PagedEngine, PageRef, PageSide } from '@/lib/reader/engine'
import type { FlipStyle } from '@/stores/settings'

export interface FlipBookHandle {
  next(): void
  prev(): void
  goTo(ref: PageRef): Promise<void>
  refresh(): void
  current(): PageRef | null
  /** page elements currently on screen */
  visibleElements(): HTMLElement[]
}

interface Props {
  engine: PagedEngine
  box: PageBox
  spread: boolean
  mode: FlipStyle
  /** page-turn animation duration (ms) */
  speed?: number
  start: PageRef
  onChange(ref: PageRef): void
  onTapCenter(): void
  onLinkClick?(href: string, section: number, rect: DOMRect): void
  onAnnotationClick?(id: string, rect: DOMRect): void
  /** trackpad pinch: +1 zoom in, -1 zoom out */
  onPinch?(dir: 1 | -1): void
  onReady?(): void
}

interface Item {
  key: string
  ref: PageRef
  el: HTMLElement
}

const FILL_AHEAD = 4
const KEEP = 10

/** Selects the word at a screen point (used for long-press → dictionary on touch screens). */
function selectWordAt(x: number, y: number): boolean {
  type CaretDoc = Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
    caretRangeFromPoint?: (x: number, y: number) => Range | null
  }
  const doc = document as CaretDoc
  let node: Node | null = null
  let offset = 0
  if (doc.caretPositionFromPoint) {
    const p = doc.caretPositionFromPoint(x, y)
    node = p?.offsetNode ?? null
    offset = p?.offset ?? 0
  } else if (doc.caretRangeFromPoint) {
    const r = doc.caretRangeFromPoint(x, y)
    node = r?.startContainer ?? null
    offset = r?.startOffset ?? 0
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || !(node.parentElement?.closest('.reader-page'))) return false
  const text = (node as Text).data
  const isWord = (ch: string | undefined) => !!ch && /[\p{L}\p{N}'’-]/u.test(ch)
  let s = Math.min(offset, text.length)
  let e = s
  while (s > 0 && isWord(text[s - 1])) s--
  while (e < text.length && isWord(text[e])) e++
  while (s < e && /['’-]/.test(text[s])) s++
  while (e > s && /['’-]/.test(text[e - 1])) e--
  if (e <= s) return false
  const range = document.createRange()
  range.setStart(node, s)
  range.setEnd(node, e)
  const sel = window.getSelection()
  sel?.removeAllRanges()
  sel?.addRange(range)
  return true
}

export const FlipBook = forwardRef<FlipBookHandle, Props>(function FlipBook(props, handleRef) {
  const { engine, box, spread, mode } = props
  const speed = props.speed ?? 650
  const rootRef = useRef<HTMLDivElement>(null)
  const cb = useRef(props)
  cb.current = props

  const state = useRef({
    items: [] as Item[],
    cache: new Map<string, HTMLElement>(),
    window: [0, 0] as [number, number],
    index: 0,
    pf: null as PageFlip | null,
    stage: null as HTMLElement | null,
    rebuilding: false,
    destroyed: false,
    animating: false,
  })

  const step = spread ? 2 : 1
  const width = spread ? box.width * 2 : box.width

  useImperativeHandle(handleRef, () => ({
    next: () => turn(1),
    prev: () => turn(-1),
    goTo: (ref) => goTo(ref),
    refresh() {
      for (const it of state.current.items) it.el.dataset.filled = ''
      fillAround(state.current.index)
    },
    current: () => state.current.items[state.current.index]?.ref ?? null,
    visibleElements() {
      const s = state.current
      return s.items.slice(s.index, s.index + step).map((i) => i.el)
    },
  }))

  // ---------- page list management ----------
  function sideOf(i: number): PageSide {
    if (!spread) return 'single'
    return i % 2 === 0 ? 'left' : 'right'
  }

  function elFor(key: string) {
    const s = state.current
    let el = s.cache.get(key)
    if (!el) {
      el = document.createElement('div')
      el.className = 'reader-page'
      el.style.width = `${box.width}px`
      el.style.height = `${box.height}px`
      s.cache.set(key, el)
    }
    return el
  }

  async function buildItems(center: number): Promise<Item[]> {
    const n = engine.sectionCount
    const a = Math.max(0, center - 1)
    const b = Math.min(n - 1, center + 1)
    const counts = await Promise.all(
      Array.from({ length: b - a + 1 }, (_, k) => engine.layoutSection(a + k)),
    )
    const items: Item[] = []
    counts.forEach((count, k) => {
      const section = a + k
      for (let p = 0; p < count; p++) {
        const key = `${section}:${p}`
        items.push({ key, ref: { section, page: p }, el: elFor(key) })
      }
      if (spread && count % 2 === 1) {
        const key = `${section}:blank`
        items.push({ key, ref: { section, page: count - 1, blank: true }, el: elFor(key) })
      }
    })
    // forget elements that left the window
    const keep = new Set(items.map((i) => i.key))
    for (const k of [...state.current.cache.keys()]) if (!keep.has(k)) state.current.cache.delete(k)
    state.current.window = [a, b]
    return items
  }

  function indexOf(items: Item[], ref: PageRef) {
    const i = items.findIndex((it) => it.ref.section === ref.section && it.ref.page === ref.page && !it.ref.blank)
    return i < 0 ? 0 : i
  }

  function fillAround(index: number) {
    const s = state.current
    s.items.forEach((it, i) => {
      if (i >= index - FILL_AHEAD && i <= index + FILL_AHEAD + 1) {
        if (it.el.dataset.filled !== '1') {
          engine.fillPage(it.el, it.ref, sideOf(i))
          it.el.dataset.filled = '1'
        }
      } else if (Math.abs(i - index) > KEEP && it.el.dataset.filled === '1') {
        it.el.innerHTML = ''
        it.el.dataset.filled = ''
      }
    })
  }

  function report() {
    const s = state.current
    const it = s.items[s.index]
    if (!it) return
    const ref = it.ref.blank && s.items[s.index + 1] ? s.items[s.index + 1].ref : it.ref
    cb.current.onChange({ section: ref.section, page: ref.page })
  }

  // ---------- curl (StPageFlip) ----------
  function mountCurl(items: Item[], index: number) {
    const root = rootRef.current!
    const host = document.createElement('div')
    host.style.width = `${width}px`
    host.style.height = `${box.height}px`
    root.appendChild(host)
    const pf = new PageFlip(host, {
      width: box.width,
      height: box.height,
      size: 'fixed',
      usePortrait: !spread,
      showCover: false,
      useMouseEvents: false,
      drawShadow: true,
      maxShadowOpacity: 0.45,
      flippingTime: speed,
      autoSize: true,
      mobileScrollSupport: false,
      showPageCorners: true,
      startPage: index,
    })
    pf.loadFromHTML(items.map((i) => i.el))
    // we handle resize by remounting; detach the library's own listener
    const ui = (pf as unknown as { ui: { onResize: () => void } }).ui
    window.removeEventListener('resize', ui.onResize)
    pf.on('flip', (e) => {
      const s = state.current
      if (s.rebuilding) return
      s.index = e.data
      fillAround(s.index)
      report()
    })
    pf.on('changeState', (e) => {
      state.current.animating = e.data !== 'read'
      // lets CSS drop expensive work (PDF text layers, backdrop blur) while a page is moving
      document.documentElement.classList.toggle('is-flipping', e.data === 'flipping' || e.data === 'user_fold')
      if (e.data === 'read') void maybeShift()
    })
    state.current.pf = pf
  }

  // ---------- slide / none ----------
  function mountStage() {
    const root = rootRef.current!
    const stage = document.createElement('div')
    Object.assign(stage.style, {
      position: 'relative',
      width: `${width}px`,
      height: `${box.height}px`,
      overflow: 'hidden',
    })
    root.appendChild(stage)
    state.current.stage = stage
  }

  function spreadEls(index: number) {
    const s = state.current
    return s.items.slice(index, index + step).map((i) => i.el)
  }

  function placeSpread(index: number, offsetPx: number, animate: boolean) {
    const els = spreadEls(index)
    els.forEach((el, k) => {
      if (el.parentElement !== state.current.stage) state.current.stage!.appendChild(el)
      Object.assign(el.style, {
        position: 'absolute',
        top: '0',
        left: `${k * box.width}px`,
        display: 'block',
        transition: animate ? `transform ${Math.round(speed * 0.5)}ms cubic-bezier(.2,.7,.2,1)` : 'none',
        transform: `translateX(${offsetPx}px)`,
      })
    })
  }

  function showStage(index: number) {
    const stage = state.current.stage!
    const visible = new Set(spreadEls(index))
    for (const child of Array.from(stage.children)) if (!visible.has(child as HTMLElement)) child.remove()
    placeSpread(index, 0, false)
  }

  function stageTurn(dir: 1 | -1, fromOffset = 0) {
    const s = state.current
    const target = s.index + dir * step
    if (target < 0 || target >= s.items.length) {
      placeSpread(s.index, 0, true)
      return
    }
    fillAround(target)
    const animate = mode === 'slide'
    placeSpread(target, dir * width + fromOffset, false)
    // force layout so the transition starts from the off-screen position
    void s.stage!.offsetWidth
    placeSpread(target, 0, animate)
    placeSpread(s.index, -dir * width, animate)
    s.index = target
    report()
    s.animating = animate
    window.setTimeout(
      () => {
        if (state.current.index === target) showStage(target)
        state.current.animating = false
        void maybeShift()
      },
      animate ? Math.round(speed * 0.5) + 10 : 0,
    )
  }

  // ---------- navigation ----------
  function turn(dir: 1 | -1) {
    const s = state.current
    if (s.rebuilding) return
    if (s.pf) {
      if (dir > 0) s.pf.flipNext('bottom')
      else s.pf.flipPrev('bottom')
    } else stageTurn(dir)
  }

  async function rebuild(center: number, target: PageRef) {
    const s = state.current
    s.rebuilding = true
    try {
      const items = await buildItems(center)
      if (s.destroyed) return
      s.items = items
      let index = indexOf(items, target)
      if (spread) index -= index % 2
      s.index = index
      fillAround(index)
      if (s.pf) {
        s.pf.updateFromHtml(items.map((i) => i.el))
        s.pf.turnToPage(index)
      } else if (s.stage) showStage(index)
    } finally {
      s.rebuilding = false
    }
    report()
  }

  async function maybeShift() {
    const s = state.current
    if (s.rebuilding || s.animating) return
    const cur = s.items[s.index]?.ref
    if (!cur) return
    const [a, b] = s.window
    const n = engine.sectionCount
    if ((cur.section === b && b < n - 1) || (cur.section === a && a > 0)) {
      await rebuild(cur.section, cur)
    }
  }

  async function goTo(ref: PageRef) {
    const s = state.current
    const [a, b] = s.window
    if (ref.section >= a && ref.section <= b && s.items.length) {
      let index = indexOf(s.items, ref)
      if (spread) index -= index % 2
      s.index = index
      fillAround(index)
      if (s.pf) s.pf.turnToPage(index)
      else showStage(index)
      report()
      await maybeShift()
    } else {
      await rebuild(ref.section, ref)
    }
  }

  // ---------- mount ----------
  useEffect(() => {
    const s = state.current
    s.destroyed = false
    let cancelled = false
    ;(async () => {
      const start = cb.current.start
      const items = await buildItems(start.section)
      if (cancelled) return
      s.items = items
      let index = indexOf(items, start)
      if (spread) index -= index % 2
      s.index = index
      fillAround(index)
      if (mode === 'curl') mountCurl(items, index)
      else {
        mountStage()
        showStage(index)
      }
      report()
      cb.current.onReady?.()
      void maybeShift()
    })()
    return () => {
      cancelled = true
      s.destroyed = true
      document.documentElement.classList.remove('is-flipping')
      try {
        s.pf?.destroy()
      } catch {
        /* already gone */
      }
      s.pf = null
      s.stage?.remove()
      s.stage = null
      if (rootRef.current) rootRef.current.innerHTML = ''
      s.cache.clear()
      s.items = []
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, box.width, box.height, spread, mode, speed])

  // ---------- gestures ----------
  useEffect(() => {
    const root = rootRef.current!
    type G = {
      id: number
      touch: boolean
      x0: number
      y0: number
      t0: number
      zone: 'left' | 'right' | 'center'
      phase: 'pending' | 'drag' | 'select' | 'done'
    }
    let g: G | null = null
    let longPress = 0
    let tapTimer = 0

    const bookPos = (x: number, y: number) => {
      const s = state.current
      const r = (s.pf ? s.pf.getUI().getDistElement() : root).getBoundingClientRect()
      return { x: x - r.left, y: y - r.top }
    }
    const zoneOf = (x: number, touch = true): G['zone'] => {
      const r = root.getBoundingClientRect()
      // touch: generous tap zones; mouse: only the outer page margin, so clicks on text select it
      const edge = touch ? r.width * (spread ? 0.14 : 0.24) : Math.min(64, r.width * 0.08)
      return x - r.left < edge ? 'left' : r.right - x < edge ? 'right' : 'center'
    }
    const hasSelection = () => {
      const sel = window.getSelection()
      return !!sel && !sel.isCollapsed && sel.toString().trim().length > 0
    }

    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      const link = (e.target as Element).closest?.('a[href]')
      if (link) return
      const touch = e.pointerType !== 'mouse'
      window.clearTimeout(tapTimer)
      g = { id: e.pointerId, touch, x0: e.clientX, y0: e.clientY, t0: performance.now(), zone: zoneOf(e.clientX, touch), phase: 'pending' }
      if (!touch && g.zone !== 'center') {
        // edges: drag/click turns pages instead of selecting text
        e.preventDefault()
        window.getSelection()?.removeAllRanges()
      }
      if (touch) {
        window.clearTimeout(longPress)
        longPress = window.setTimeout(() => {
          if (g && g.phase === 'pending') {
            g.phase = 'select'
            // phones: select the word under the finger ourselves, so the dictionary opens the same
            // way on every browser instead of depending on each one's native long-press behaviour
            selectWordAt(g.x0, g.y0)
          }
        }, 450)
      }
    }

    const move = (e: PointerEvent) => {
      const s = state.current
      if (!g || g.id !== e.pointerId) {
        if (e.pointerType === 'mouse' && e.buttons === 0 && s.pf && !s.animating && !hasSelection()) {
          if (zoneOf(e.clientX, false) !== 'center') s.pf.userMove(bookPos(e.clientX, e.clientY), false)
        }
        return
      }
      const dx = e.clientX - g.x0
      const dy = e.clientY - g.y0
      if (g.phase === 'pending') {
        const mouseCenter = !g.touch && g.zone === 'center'
        if (mouseCenter) return // native text selection
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2 && !hasSelection() && !s.rebuilding) {
          g.phase = 'drag'
          window.clearTimeout(longPress)
          window.getSelection()?.removeAllRanges()
          try {
            root.setPointerCapture(e.pointerId)
          } catch {
            /* pointer already released */
          }
          if (s.pf) {
            s.pf.startUserTouch(bookPos(g.x0, g.y0))
            s.pf.userMove(bookPos(e.clientX, e.clientY), true)
          }
        } else if (Math.abs(dy) > 14 && !g.touch) {
          g.phase = 'done'
        }
        return
      }
      if (g.phase === 'drag') {
        e.preventDefault()
        if (s.pf) s.pf.userMove(bookPos(e.clientX, e.clientY), true)
        else if (mode === 'slide') {
          const dir = dx < 0 ? 1 : -1
          const target = s.index + dir * step
          if (target >= 0 && target < s.items.length) {
            fillAround(target)
            const stage = s.stage!
            for (const child of Array.from(stage.children)) {
              const el = child as HTMLElement
              if (!spreadEls(s.index).includes(el) && !spreadEls(target).includes(el)) el.remove()
            }
            placeSpread(target, dir * width + dx, false)
          }
          placeSpread(s.index, dx, false)
        }
      }
    }

    const up = (e: PointerEvent) => {
      const s = state.current
      window.clearTimeout(longPress)
      if (!g || g.id !== e.pointerId) return
      const dx = e.clientX - g.x0
      const dt = performance.now() - g.t0
      const cur = g
      g = null
      if (cur.phase === 'drag') {
        const fast = dt < 320 && Math.abs(dx) > 30
        if (s.pf) {
          const pos = bookPos(e.clientX, e.clientY)
          if (fast) {
            if (dx > 0) s.pf.flipPrev(cur.y0 - root.getBoundingClientRect().top > box.height / 2 ? 'bottom' : 'top')
            else s.pf.flipNext(cur.y0 - root.getBoundingClientRect().top > box.height / 2 ? 'bottom' : 'top')
            s.pf.userStop(pos, true)
          } else s.pf.userStop(pos)
        } else {
          const commit = fast || Math.abs(dx) > width * 0.22
          if (commit) stageTurn(dx < 0 ? 1 : -1, dx)
          else {
            placeSpread(s.index, 0, true)
            const t = s.index + (dx < 0 ? step : -step)
            if (t >= 0 && t < s.items.length) placeSpread(t, (dx < 0 ? 1 : -1) * width, true)
          }
        }
        return
      }
      if (cur.phase !== 'pending') return
      const moved = Math.hypot(e.clientX - cur.x0, e.clientY - cur.y0)
      if (moved > 8 || dt > 400 || hasSelection()) return
      if ((e.target as Element).closest?.('a[href]')) return
      const mark = (e.target as Element).closest?.('mark.bk-hl') as HTMLElement | null
      if (mark?.dataset.annotation && cb.current.onAnnotationClick) {
        cb.current.onAnnotationClick(mark.dataset.annotation, mark.getBoundingClientRect())
        return
      }
      if (cur.zone === 'right') turn(1)
      else if (cur.zone === 'left') turn(-1)
      else {
        // wait to see whether this was the first half of a double-click (word selection)
        window.clearTimeout(tapTimer)
        tapTimer = window.setTimeout(() => {
          if (!hasSelection()) cb.current.onTapCenter()
        }, 280)
      }
    }

    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.('a[href]')
      if (!a) return
      e.preventDefault()
      if (e.detail > 1) return // a double-click shouldn't open the link twice
      const href = a.getAttribute('href')!
      const section = Number((a.closest('.reader-page') as HTMLElement | null)?.dataset.section ?? 0)
      cb.current.onLinkClick?.(href, section, a.getBoundingClientRect())
    }

    // ---- trackpad / mouse wheel: two-finger swipe (or wheel) turns one page per gesture ----
    let accX = 0
    let accY = 0
    let locked = false
    let lockedAt = 0
    let lastMag = 0
    let rising = 0
    let idle = 0
    let pinchAcc = 1
    const inPanel = (t: EventTarget | null) =>
      !!(t as Element | null)?.closest?.('[data-slot="popover-content"], [role="dialog"], [role="menu"], [data-radix-scroll-area-viewport], [data-slot="sheet-content"]')
    const wheel = (e: WheelEvent) => {
      if (inPanel(e.target)) return
      if (e.ctrlKey) {
        // pinch-to-zoom arrives as ctrl+wheel (Chromium); change text size instead of zooming the page
        e.preventDefault()
        pinchAcc *= Math.exp(-e.deltaY / 100)
        if (pinchAcc > 1.15 || pinchAcc < 0.87) {
          cb.current.onPinch?.(pinchAcc > 1 ? 1 : -1)
          pinchAcc = 1
        }
        return
      }
      e.preventDefault()
      const dx = e.deltaMode === 1 ? e.deltaX * 30 : e.deltaX
      const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY
      const mag = Math.max(Math.abs(dx), Math.abs(dy))
      // a pause in the event stream ends the gesture (incl. its momentum tail)
      window.clearTimeout(idle)
      idle = window.setTimeout(() => {
        locked = false
        accX = accY = 0
        lastMag = 0
        rising = 0
      }, 220)
      // Momentum after lifting the fingers decays but jitters up and down, so a single bump must
      // not count as a new swipe. Only a sustained acceleration (3 rising events in a row) after
      // the turn has finished animating starts a new gesture.
      rising = mag > lastMag + 0.5 ? rising + 1 : 0
      lastMag = mag
      const s = state.current
      if (locked && !s.animating && performance.now() - lockedAt > 380 && rising >= 3 && mag > 12) {
        locked = false
        accX = accY = 0
      }
      if (locked || s.rebuilding || s.animating) return
      accX += dx
      accY += dy
      const horizontal = Math.abs(accX) > Math.abs(accY)
      if ((horizontal && Math.abs(accX) > 40) || (!horizontal && Math.abs(accY) > 80)) {
        turn((horizontal ? accX : accY) > 0 ? 1 : -1)
        locked = true
        lockedAt = performance.now()
        rising = 0
      }
    }
    // Safari / WKWebView report pinch as gesture events
    let gestureBase = 1
    const gstart = (e: Event) => {
      e.preventDefault()
      gestureBase = 1
    }
    const gchange = (e: Event) => {
      e.preventDefault()
      const scale = (e as unknown as { scale: number }).scale
      if (scale / gestureBase > 1.15 || scale / gestureBase < 0.87) {
        cb.current.onPinch?.(scale > gestureBase ? 1 : -1)
        gestureBase = scale
      }
    }
    window.addEventListener('wheel', wheel, { passive: false })
    window.addEventListener('gesturestart', gstart, { passive: false } as AddEventListenerOptions)
    window.addEventListener('gesturechange', gchange, { passive: false } as AddEventListenerOptions)

    root.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    root.addEventListener('click', click)
    return () => {
      window.removeEventListener('wheel', wheel)
      window.removeEventListener('gesturestart', gstart)
      window.removeEventListener('gesturechange', gchange)
      window.clearTimeout(idle)
      root.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      root.removeEventListener('click', click)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, box.width, box.height, spread, mode])

  return (
    <div
      ref={rootRef}
      className="relative select-text"
      style={{ width, height: box.height, touchAction: 'none' }}
    />
  )
})
