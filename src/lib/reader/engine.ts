import type { Annotation, Locator } from '@/lib/db'

export interface PageBox {
  width: number
  height: number
}

export type PageSide = 'left' | 'right' | 'single'

export interface PageRef {
  section: number
  page: number
  /** padding page that keeps spreads aligned */
  blank?: boolean
}

export interface ThemeColors {
  paper: string
  ink: string
  muted: string
  name: 'light' | 'sepia' | 'dark'
}

/** What the FlipBook needs from a format engine. */
export interface PagedEngine {
  readonly kind: 'reflow' | 'pdf'
  readonly sectionCount: number
  /** lays out a section for the current box and returns its page count */
  layoutSection(section: number): Promise<number>
  pageCount(section: number): number | undefined
  fillPage(el: HTMLElement, ref: PageRef, side: PageSide): void
  /** 0..1 through the whole book */
  percentOf(ref: PageRef): number
  locatorOf(ref: PageRef): Locator
  pageOf(locator: Locator): Promise<PageRef>
  chapterTitle(section: number, page?: number): string
  setAnnotations(list: Annotation[]): void
  destroy(): void
}

/** `margin` is the side margin as a fraction of the page width */
export function pageInsets(box: PageBox, margin: number) {
  const side = Math.round(Math.min(140, Math.max(12, box.width * margin)))
  const compact = box.height < 600
  return { top: compact ? 40 : 52, bottom: compact ? 36 : 48, left: side, right: side }
}
