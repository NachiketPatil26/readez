declare module '@foliate/*'

declare module 'page-flip/dist/js/page-flip.module.js' {
  export interface Point {
    x: number
    y: number
  }
  export interface FlipSettings {
    width: number
    height: number
    size?: 'fixed' | 'stretch'
    startPage?: number
    drawShadow?: boolean
    flippingTime?: number
    usePortrait?: boolean
    startZIndex?: number
    autoSize?: boolean
    maxShadowOpacity?: number
    showCover?: boolean
    mobileScrollSupport?: boolean
    clickEventForward?: boolean
    useMouseEvents?: boolean
    swipeDistance?: number
    showPageCorners?: boolean
    disableFlipByClick?: boolean
  }
  export type FlipState = 'user_fold' | 'fold_corner' | 'flipping' | 'read'
  export class PageFlip {
    constructor(el: HTMLElement, settings: FlipSettings)
    loadFromHTML(items: HTMLElement[]): void
    updateFromHtml(items: HTMLElement[]): void
    destroy(): void
    update(): void
    clear(): void
    turnToPage(page: number): void
    turnToNextPage(): void
    turnToPrevPage(): void
    flipNext(corner?: 'top' | 'bottom'): void
    flipPrev(corner?: 'top' | 'bottom'): void
    flip(page: number, corner?: 'top' | 'bottom'): void
    getPageCount(): number
    getCurrentPageIndex(): number
    getOrientation(): 'portrait' | 'landscape'
    getState(): FlipState
    getUI(): { getDistElement(): HTMLElement }
    startUserTouch(pos: Point): void
    userMove(pos: Point, isTouch: boolean): void
    userStop(pos: Point, isSwipe?: boolean): void
    on(event: 'flip', cb: (e: { data: number }) => void): this
    on(event: 'changeState', cb: (e: { data: FlipState }) => void): this
    on(event: 'init' | 'update', cb: (e: { data: { page: number; mode: string } }) => void): this
    on(event: 'changeOrientation', cb: (e: { data: string }) => void): this
    off(event: string): void
  }
}
