import { BookmarkIcon, DownloadIcon, FileTextIcon, HighlighterIcon, PrinterIcon, ListIcon, LoaderCircleIcon, ScanSearchIcon, StickyNoteIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { Annotation, Bookmark } from '@/lib/db'
import type { TocItem } from '@/lib/formats/types'
import type { XrayEntry } from '@/lib/reader/xray'
import { cn } from '@/lib/utils'

interface Props {
  toc: TocItem[]
  currentChapter: string
  bookmarks: Bookmark[]
  annotations: Annotation[]
  tab: string
  onTab(tab: string): void
  onToc(item: TocItem): void
  onBookmark(b: Bookmark): void
  onDeleteBookmark(b: Bookmark): void
  onAnnotation(a: Annotation): void
  onDeleteAnnotation(a: Annotation): void
  xray: XrayEntry[] | null
  xrayBusy: boolean
  onBuildXray(): void
  onXrayTerm(term: string): void
  onExport(format: 'md' | 'print'): void
}

const pct = (p: number) => `${Math.max(1, Math.round(p * 100))}%`

function TocList({ items, depth, current, onToc }: { items: TocItem[]; depth: number; current: string; onToc(i: TocItem): void }) {
  return (
    <ul className={cn(depth > 0 && 'ml-3 border-l border-border/70 pl-1')}>
      {items.map((item, i) => (
        <li key={`${item.href}-${i}`}>
          <button
            onClick={() => onToc(item)}
            className={cn(
              'w-full rounded-md px-3 py-2 text-left text-sm leading-snug transition-colors hover:bg-muted',
              depth === 0 ? 'font-medium' : 'text-muted-foreground',
              item.label === current && 'bg-primary/10 text-primary hover:bg-primary/15',
            )}
          >
            {item.label}
          </button>
          {item.subitems && depth < 3 && <TocList items={item.subitems} depth={depth + 1} current={current} onToc={onToc} />}
        </li>
      ))}
    </ul>
  )
}

function Empty({ icon: Icon, title, hint }: { icon: typeof ListIcon; title: string; hint: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <Icon className="mb-3 size-8 text-muted-foreground/50" />
      <div className="text-sm font-medium">{title}</div>
      <div className="mt-1 text-xs text-muted-foreground">{hint}</div>
    </div>
  )
}

export function ContentsPanel(p: Props) {
  return (
    <Tabs value={p.tab} onValueChange={p.onTab} className="flex min-h-0 flex-1 flex-col gap-0">
      <div className="px-4 pb-3">
        <TabsList className="w-full">
          <TabsTrigger value="contents">Contents</TabsTrigger>
          <TabsTrigger value="bookmarks">Bookmarks</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
          <TabsTrigger value="xray">X-ray</TabsTrigger>
        </TabsList>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <TabsContent value="contents" className="px-2 pb-6">
          {p.toc.length ? (
            <TocList items={p.toc} depth={0} current={p.currentChapter} onToc={p.onToc} />
          ) : (
            <Empty icon={ListIcon} title="No table of contents" hint="This book doesn't include one." />
          )}
        </TabsContent>
        <TabsContent value="bookmarks" className="px-2 pb-6">
          {p.bookmarks.length ? (
            <ul className="flex flex-col">
              {p.bookmarks.map((b) => (
                <li key={b.id} className="group flex items-start gap-1 rounded-md hover:bg-muted">
                  <button className="min-w-0 flex-1 px-3 py-2.5 text-left" onClick={() => p.onBookmark(b)}>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <BookmarkIcon className="size-3 fill-primary text-primary" />
                      <span className="truncate">{b.chapter}</span>
                      <span className="ml-auto tabular-nums">{pct(b.percent)}</span>
                    </div>
                    <div className="mt-1 line-clamp-2 text-sm">{b.snippet || 'Bookmarked page'}</div>
                  </button>
                  <Button variant="ghost" size="icon-sm" className="mt-2 mr-1 opacity-0 group-hover:opacity-100" onClick={() => p.onDeleteBookmark(b)} aria-label="Delete bookmark">
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={BookmarkIcon} title="No bookmarks yet" hint="Tap the ribbon in the top corner of a page to bookmark it." />
          )}
        </TabsContent>
        <TabsContent value="notes" className="px-2 pb-6">
          {(p.annotations.length > 0 || p.bookmarks.length > 0) && (
            <div className="flex justify-end px-1 pb-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="xs" className="text-muted-foreground">
                    <DownloadIcon /> Export
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => p.onExport('md')}>
                    <FileTextIcon /> Markdown (.md)
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => p.onExport('print')}>
                    <PrinterIcon /> PDF / Print
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
          {p.annotations.length ? (
            <ul className="flex flex-col">
              {p.annotations.map((a) => (
                <li key={a.id} className="group flex items-start gap-1 rounded-md hover:bg-muted">
                  <button className="min-w-0 flex-1 px-3 py-2.5 text-left" onClick={() => p.onAnnotation(a)}>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className={cn('size-2.5 rounded-full', `bk-hl-${a.color}`)} />
                      <span className="truncate">{a.chapter}</span>
                      <span className="ml-auto tabular-nums">{pct(a.percent)}</span>
                    </div>
                    <div className={cn('mt-1 line-clamp-3 border-l-2 pl-2 text-sm', `border-current`)}>{a.text}</div>
                    {a.note && (
                      <div className="mt-1.5 flex gap-1.5 text-xs text-muted-foreground">
                        <StickyNoteIcon className="mt-px size-3 shrink-0" />
                        <span className="line-clamp-3">{a.note}</span>
                      </div>
                    )}
                  </button>
                  <Button variant="ghost" size="icon-sm" className="mt-2 mr-1 opacity-0 group-hover:opacity-100" onClick={() => p.onDeleteAnnotation(a)} aria-label="Delete highlight">
                    <Trash2Icon />
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon={HighlighterIcon} title="No highlights or notes" hint="Select text in the book to highlight it or add a note." />
          )}
        </TabsContent>
        <TabsContent value="xray" className="px-2 pb-6">
          <XrayList {...p} />
        </TabsContent>
      </ScrollArea>
    </Tabs>
  )
}

function XrayList({ xray, xrayBusy, onBuildXray, onXrayTerm }: Props) {
  if (!xray) {
    return (
      <div className="flex flex-col items-center px-6 py-14 text-center">
        <ScanSearchIcon className="mb-3 size-8 text-muted-foreground/50" />
        <div className="text-sm font-medium">X-ray this book</div>
        <div className="mt-1 text-xs text-muted-foreground">Find the people, places and terms that keep coming up, and where they appear.</div>
        <Button className="mt-4" size="sm" onClick={onBuildXray} disabled={xrayBusy}>
          {xrayBusy ? <LoaderCircleIcon className="animate-spin" /> : <ScanSearchIcon />}
          {xrayBusy ? 'Reading the book…' : 'Build X-ray'}
        </Button>
      </div>
    )
  }
  if (!xray.length) return <Empty icon={ScanSearchIcon} title="Nothing stood out" hint="No recurring names or terms were found." />
  const max = xray[0].count
  return (
    <ul className="flex flex-col">
      {xray.map((x) => (
        <li key={x.term}>
          <button className="w-full rounded-md px-3 py-2 text-left hover:bg-muted" onClick={() => onXrayTerm(x.term)}>
            <div className="flex items-baseline gap-2">
              <span className="truncate text-sm font-medium">{x.term}</span>
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">{x.count}</span>
            </div>
            {/* where in the book it appears */}
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
              {x.positions.map((pos, i) => (
                <span key={i} className="absolute top-0 h-full w-px bg-primary/70" style={{ left: `${pos * 100}%` }} />
              ))}
            </div>
            <div className="mt-1 h-0.5 rounded-full bg-primary/30" style={{ width: `${(x.count / max) * 100}%` }} />
          </button>
        </li>
      ))}
    </ul>
  )
}
