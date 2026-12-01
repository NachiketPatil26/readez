import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowDownUpIcon,
  BookOpenIcon,
  CheckIcon,
  FolderPlusIcon,
  LayoutGridIcon,
  ListIcon,
  LoaderCircleIcon,
  MoreVerticalIcon,
  PaletteIcon,
  PencilIcon,
  StarIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  UploadIcon,
  XIcon,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { BookCover } from '@/components/library/BookCover'
import { BookDetailsDialog } from '@/components/library/BookDetailsDialog'
import { Logo, MainNavBottom, MainNavTabs } from '@/components/MainNav'
import { DisplaySettings } from '@/components/reader/DisplaySettings'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ThemeToggle } from '@/components/ThemeToggle'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { type Book, db, type Progress as ProgressRow, uuid } from '@/lib/db'
import { ACCEPTED_EXTENSIONS, FORMAT_LABEL } from '@/lib/formats'
import { deleteBook, importFile } from '@/lib/library'
import { requestPersistence } from '@/lib/storage'
import { cn } from '@/lib/utils'
import { useSettings } from '@/stores/settings'

type Filter = { kind: 'all' } | { kind: 'reading' } | { kind: 'finished' } | { kind: 'shelf'; id: string } | { kind: 'tag'; tag: string }

const pct = (p?: ProgressRow) => Math.round((p?.percent ?? 0) * 100)

export function LibraryPage() {
  const books = useLiveQuery(() => db.books.filter((b) => !b.deleted).toArray(), [])
  const progressRows = useLiveQuery(() => db.progress.toArray(), [])
  const shelves = useLiveQuery(() => db.shelves.filter((s) => !s.deleted).sortBy('name'), [])
  const sort = useSettings((s) => s.librarySort)
  const view = useSettings((s) => s.libraryView)
  const coverSize = useSettings((s) => s.coverSize)
  const set = useSettings((s) => s.set)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>({ kind: 'all' })
  const [importing, setImporting] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [toDelete, setToDelete] = useState<Book | null>(null)
  const [newShelfFor, setNewShelfFor] = useState<Book | null | 'none'>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const progress = useMemo(() => new Map((progressRows ?? []).map((p) => [p.bookId, p])), [progressRows])

  const handleFiles = useCallback(async (files: FileList | File[]) => {
    const list = Array.from(files)
    if (!list.length) return
    setImporting((n) => n + list.length)
    let added = 0
    for (const file of list) {
      try {
        const { duplicate, book } = await importFile(file)
        if (duplicate) toast.info(`“${book.title}” is already in your library`)
        else added++
      } catch (e) {
        console.error(e)
        toast.error(`Couldn't open ${file.name}`, { description: e instanceof Error ? e.message : undefined })
      } finally {
        setImporting((n) => n - 1)
      }
    }
    if (added) {
      toast.success(added === 1 ? 'Book added to your library' : `${added} books added to your library`)
      // books live in this browser: ask it not to clear them automatically
      void requestPersistence()
    }
  }, [])

  // drag & drop anywhere on the page
  useEffect(() => {
    let depth = 0
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return
      depth++
      setDragging(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (!depth) setDragging(false)
    }
    const over = (e: DragEvent) => e.preventDefault()
    const drop = (e: DragEvent) => {
      e.preventDefault()
      depth = 0
      setDragging(false)
      if (e.dataTransfer?.files.length) void handleFiles(e.dataTransfer.files)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [handleFiles])

  const visible = useMemo(() => {
    let list = books ?? []
    const q = query.trim().toLowerCase()
    if (q) list = list.filter((b) => b.title.toLowerCase().includes(q) || b.author.toLowerCase().includes(q) || b.series?.toLowerCase().includes(q) || b.tags?.some((t) => t.toLowerCase().includes(q)))
    if (filter.kind === 'reading') list = list.filter((b) => !b.finished && (progress.get(b.id)?.percent ?? 0) > 0)
    if (filter.kind === 'finished') list = list.filter((b) => b.finished)
    if (filter.kind === 'shelf') list = list.filter((b) => b.shelves.includes(filter.id))
    if (filter.kind === 'tag') list = list.filter((b) => b.tags?.includes(filter.tag))
    const by = {
      recent: (a: Book, b: Book) => (b.lastOpenedAt ?? b.addedAt) - (a.lastOpenedAt ?? a.addedAt),
      added: (a: Book, b: Book) => b.addedAt - a.addedAt,
      title: (a: Book, b: Book) => a.title.localeCompare(b.title),
      author: (a: Book, b: Book) => a.author.localeCompare(b.author) || a.title.localeCompare(b.title),
      series: (a: Book, b: Book) =>
        (a.series ? 0 : 1) - (b.series ? 0 : 1) ||
        (a.series ?? '').localeCompare(b.series ?? '') ||
        (a.seriesIndex ?? 0) - (b.seriesIndex ?? 0) ||
        a.title.localeCompare(b.title),
      rating: (a: Book, b: Book) => (b.rating ?? 0) - (a.rating ?? 0) || a.title.localeCompare(b.title),
    }[sort]
    return [...list].sort(by)
  }, [books, query, filter, sort, progress])

  const allTags = useMemo(() => [...new Set((books ?? []).flatMap((b) => b.tags ?? []))].sort(), [books])
  const [editing, setEditing] = useState<Book | null>(null)

  const continueBook = useMemo(() => {
    const opened = (books ?? []).filter((b) => b.lastOpenedAt && !b.finished)
    return opened.sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!)[0]
  }, [books])

  const toggleShelf = (book: Book, shelfId: string) => {
    const shelvesNext = book.shelves.includes(shelfId) ? book.shelves.filter((s) => s !== shelfId) : [...book.shelves, shelfId]
    void db.books.update(book.id, { shelves: shelvesNext, updatedAt: Date.now() })
  }

  const loading = books === undefined
  const empty = !loading && books.length === 0

  return (
    <div className="min-h-full bg-background">
      {/* App bar */}
      <header className="safe-top glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-14 max-w-7xl 2xl:max-w-[1680px] items-center gap-2 px-4 sm:gap-3 sm:px-6">
          <Logo />
          <MainNavTabs />
          <div className="relative max-w-md min-w-0 flex-1 md:min-w-48">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              className="h-9 rounded-full border-transparent bg-muted pl-9 shadow-none focus-visible:bg-background"
            />
            {query && (
              <button className="absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground" onClick={() => setQuery('')} aria-label="Clear search">
                <XIcon className="size-4" />
              </button>
            )}
          </div>
          <div className="ml-auto flex items-center gap-1">
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Sort and view">
                      <ArrowDownUpIcon />
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Sort & view</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuLabel>View</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={view} onValueChange={(v) => set({ libraryView: v as typeof view })}>
                  <DropdownMenuRadioItem value="grid">
                    <LayoutGridIcon className="text-muted-foreground" /> Grid
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="list">
                    <ListIcon className="text-muted-foreground" /> List
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Sort by</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={sort} onValueChange={(v) => set({ librarySort: v as typeof sort })}>
                  <DropdownMenuRadioItem value="recent">Recently read</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="added">Recently added</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="title">Title</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="author">Author</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="series">Series</DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="rating">Your rating</DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            <ThemeToggle />
            <Popover>
              <Tooltip>
                <TooltipTrigger asChild>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon" aria-label="Customise & storage">
                      <PaletteIcon />
                    </Button>
                  </PopoverTrigger>
                </TooltipTrigger>
                <TooltipContent>Customise & storage</TooltipContent>
              </Tooltip>
              <PopoverContent align="end" collisionPadding={8} className="w-[min(380px,calc(100vw-16px))] p-4">
                <DisplaySettings kind="app" />
              </PopoverContent>
            </Popover>
            <Button className="ml-1 rounded-full px-3.5 shadow-none" onClick={() => fileInput.current?.click()}>
              {importing ? <LoaderCircleIcon className="animate-spin" /> : <UploadIcon />}
              <span className="hidden sm:inline">Upload</span>
            </Button>
            <input
              ref={fileInput}
              type="file"
              multiple
              accept={ACCEPTED_EXTENSIONS.join(',')}
              className="hidden"
              onChange={(e) => {
                if (e.target.files) void handleFiles(e.target.files)
                e.target.value = ''
              }}
            />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 pt-6 pb-28 sm:px-6 md:pb-16">
        {empty ? (
          <EmptyState onUpload={() => fileInput.current?.click()} />
        ) : (
          <>
            {continueBook && !query && filter.kind === 'all' && (
              <ContinueCard book={continueBook} progress={progress.get(continueBook.id)} />
            )}

            {/* Filters */}
            <div className="scrollbar-none -mx-4 mb-6 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <Chip active={filter.kind === 'all'} onClick={() => setFilter({ kind: 'all' })}>
                All books
              </Chip>
              <Chip active={filter.kind === 'reading'} onClick={() => setFilter({ kind: 'reading' })}>
                Reading
              </Chip>
              <Chip active={filter.kind === 'finished'} onClick={() => setFilter({ kind: 'finished' })}>
                Finished
              </Chip>
              {shelves?.map((s) => (
                <Chip key={s.id} active={filter.kind === 'shelf' && filter.id === s.id} onClick={() => setFilter({ kind: 'shelf', id: s.id })}>
                  {s.name}
                </Chip>
              ))}
              {allTags.map((t) => (
                <Chip key={`tag-${t}`} active={filter.kind === 'tag' && filter.tag === t} onClick={() => setFilter({ kind: 'tag', tag: t })}>
                  #{t}
                </Chip>
              ))}
              <Button variant="ghost" size="sm" className="shrink-0 rounded-full text-muted-foreground" onClick={() => setNewShelfFor('none')}>
                <PlusIcon /> Shelf
              </Button>
            </div>

            {visible.length === 0 && !loading ? (
              <p className="py-20 text-center text-sm text-muted-foreground">No books here yet.</p>
            ) : view === 'grid' ? (
              <div
                className="grid gap-x-4 gap-y-7 sm:gap-x-6 sm:gap-y-9"
                style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${coverSize}px, 40vw), 1fr))` }}
              >
                {visible.map((b) => (
                  <BookCard
                    key={b.id}
                    book={b}
                    progress={progress.get(b.id)}
                    menu={
                      <BookMenu
                        book={b}
                        shelves={shelves ?? []}
                        onToggleShelf={toggleShelf}
                        onNewShelf={() => setNewShelfFor(b)}
                        onDelete={() => setToDelete(b)}
                        onEdit={() => setEditing(b)}
                      />
                    }
                  />
                ))}
                {Array.from({ length: importing }, (_, i) => (
                  <div key={`imp-${i}`} className="flex flex-col gap-2">
                    <div className="grid aspect-[2/3] animate-pulse place-items-center rounded-[4px] bg-muted">
                      <LoaderCircleIcon className="size-5 animate-spin text-muted-foreground" />
                    </div>
                    <div className="h-3 w-3/4 rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-border/70 rounded-xl border bg-card">
                {visible.map((b) => (
                  <div key={b.id} className="flex items-center gap-4 p-3 hover:bg-muted/50">
                    <Link to={`/read/${b.id}`} className="flex min-w-0 flex-1 items-center gap-4">
                      <BookCover book={b} className="w-11 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{b.title}</div>
                        <div className="truncate text-sm text-muted-foreground">{b.author || 'Unknown author'}</div>
                      </div>
                      <div className="hidden w-40 items-center gap-2 sm:flex">
                        <Progress value={pct(progress.get(b.id))} className="h-1" />
                        <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{pct(progress.get(b.id))}%</span>
                      </div>
                      <span className="hidden w-16 text-xs text-muted-foreground md:block">{FORMAT_LABEL[b.format]}</span>
                    </Link>
                    <BookMenu
                      book={b}
                      shelves={shelves ?? []}
                      onToggleShelf={toggleShelf}
                      onNewShelf={() => setNewShelfFor(b)}
                      onDelete={() => setToDelete(b)}
                      onEdit={() => setEditing(b)}
                    />
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </main>

      <MainNavBottom />

      {/* drop overlay */}
      <div
        className={cn(
          'pointer-events-none fixed inset-0 z-50 grid place-items-center bg-background/70 backdrop-blur-sm transition-opacity',
          dragging ? 'opacity-100' : 'opacity-0',
        )}
      >
        <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-primary/60 bg-card px-16 py-12 shadow-xl">
          <UploadIcon className="size-8 text-primary" />
          <div className="text-lg font-medium">Drop to add to your library</div>
          <div className="text-sm text-muted-foreground">EPUB, PDF, MOBI, AZW3, FB2, CBZ, DOCX, TXT, Markdown</div>
        </div>
      </div>

      <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{toDelete?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              The book, its bookmarks and highlights will be removed from this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (toDelete) void deleteBook(toDelete.id).then(() => toast('Book removed'))
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <BookDetailsDialog book={editing} onClose={() => setEditing(null)} />

      <NewShelfDialog
        open={newShelfFor !== null}
        onClose={() => setNewShelfFor(null)}
        onCreate={async (name) => {
          const now = Date.now()
          const id = uuid()
          await db.shelves.add({ id, name, createdAt: now, updatedAt: now })
          if (newShelfFor && newShelfFor !== 'none') toggleShelf(newShelfFor, id)
          setNewShelfFor(null)
        }}
      />
    </div>
  )
}

function Chip({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick(): void }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'h-8 shrink-0 rounded-full border px-3.5 text-sm font-medium transition-colors',
        active
          ? 'border-transparent bg-primary/12 text-primary dark:bg-primary/20'
          : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
      )}
    >
      {children}
    </button>
  )
}

function BookCard({ book, progress, menu }: { book: Book; progress?: ProgressRow; menu: React.ReactNode }) {
  const p = pct(progress)
  return (
    <div className="group flex min-w-0 flex-col">
      <Link to={`/read/${book.id}`} className="block rounded-[4px] outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <BookCover book={book} className="transition-transform duration-300 group-hover:-translate-y-1" />
      </Link>
      <div className="mt-2.5 flex items-start gap-1">
        <Link to={`/read/${book.id}`} className="min-w-0 flex-1">
          <div className="line-clamp-2 text-[0.85rem] leading-snug font-medium">{book.title}</div>
          <div className="mt-0.5 truncate text-xs text-muted-foreground">{book.author || 'Unknown author'}</div>
          {book.series && (
            <div className="mt-0.5 truncate text-[0.7rem] text-primary/90">
              {book.series}
              {book.seriesIndex !== undefined && ` · #${book.seriesIndex}`}
            </div>
          )}
        </Link>
        <div className="-mt-1 -mr-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:has-[[aria-expanded=true]]:opacity-100">{menu}</div>
      </div>
      <div className="mt-2 flex items-center gap-2 text-[0.7rem] text-muted-foreground">
        {book.finished ? (
          <span className="flex items-center gap-1 font-medium text-primary">
            <CheckIcon className="size-3" /> Finished
          </span>
        ) : p > 0 ? (
          <>
            <Progress value={p} className="h-[3px] flex-1" />
            <span className="font-mono tabular-nums">{p}%</span>
          </>
        ) : (
          <span className="rounded-sm bg-muted px-1.5 py-px font-mono text-[0.65rem] font-medium tracking-wide">NEW</span>
        )}
        {!!book.rating && (
          <span className="ml-auto flex items-center gap-0.5 text-amber-500">
            <StarIcon className="size-3 fill-current" />
            {book.rating}
          </span>
        )}
      </div>
    </div>
  )
}

function BookMenu({
  book,
  shelves,
  onToggleShelf,
  onNewShelf,
  onDelete,
  onEdit,
}: {
  book: Book
  shelves: { id: string; name: string }[]
  onToggleShelf(b: Book, id: string): void
  onNewShelf(): void
  onDelete(): void
  onEdit(): void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Book options">
          <MoreVerticalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem asChild>
          <Link to={`/read/${book.id}`}>
            <BookOpenIcon /> Read
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onEdit}>
          <PencilIcon /> Edit details
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => void db.books.update(book.id, { finished: !book.finished, finishedAt: book.finished ? undefined : Date.now(), updatedAt: Date.now() })}
        >
          <CheckIcon /> {book.finished ? 'Mark as unread' : 'Mark as finished'}
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <FolderPlusIcon className="text-muted-foreground" /> Add to shelf
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent className="w-48">
            {shelves.map((s) => (
              <DropdownMenuCheckboxItem
                key={s.id}
                checked={book.shelves.includes(s.id)}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={() => onToggleShelf(book, s.id)}
              >
                {s.name}
              </DropdownMenuCheckboxItem>
            ))}
            {shelves.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onClick={onNewShelf}>
              <PlusIcon /> New shelf…
            </DropdownMenuItem>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={onDelete}>
          <Trash2Icon /> Remove from library
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ContinueCard({ book, progress }: { book: Book; progress?: ProgressRow }) {
  const p = pct(progress)
  return (
    <Link
      to={`/read/${book.id}`}
      className="glass group relative mb-8 flex items-center gap-5 overflow-hidden rounded-3xl p-4 transition-shadow sm:gap-7 sm:p-6"
    >
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.13] blur-3xl"
        style={{ background: book.tint ? `radial-gradient(circle at 15% 50%, ${book.tint}, transparent 70%)` : undefined }}
      />
      <BookCover book={book} className="relative w-20 shrink-0 sm:w-24" />
      <div className="relative min-w-0 flex-1">
        <div className="font-mono text-[0.7rem] font-medium tracking-wider text-primary uppercase">Continue reading</div>
        <div className="mt-1.5 line-clamp-2 text-xl leading-tight font-semibold sm:text-2xl">{book.title}</div>
        <div className="mt-1 truncate text-sm text-muted-foreground">{book.author || 'Unknown author'}</div>
        <div className="mt-4 flex max-w-sm items-center gap-3">
          <Progress value={p} className="h-1" />
          <span className="font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">{p}% read</span>
        </div>
        {progress?.label && <div className="mt-2 truncate text-xs text-muted-foreground">{progress.label}</div>}
      </div>
      <Button className="relative hidden rounded-full sm:inline-flex" tabIndex={-1}>
        <BookOpenIcon /> Resume
      </Button>
    </Link>
  )
}

function EmptyState({ onUpload }: { onUpload(): void }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center py-20 text-center">
      <div className="relative mb-8 h-36 w-48">
        {[-14, 0, 14].map((r, i) => (
          <div
            key={r}
            className="absolute top-2 left-1/2 h-32 w-22 rounded-[4px] border bg-card shadow-md"
            style={{ transform: `translateX(-50%) rotate(${r}deg) translateY(${i === 1 ? -6 : 4}px)`, zIndex: i === 1 ? 2 : 1 }}
          >
            <div className="m-3 h-1.5 w-2/3 rounded bg-muted" />
            <div className="mx-3 h-1 w-1/2 rounded bg-muted" />
            {i === 1 && <BookOpenIcon className="mx-auto mt-6 size-7 text-primary/70" />}
          </div>
        ))}
      </div>
      <h1 className="text-3xl font-semibold tracking-tighter">Your library is empty</h1>
      <p className="mt-3 text-muted-foreground">
        Upload books from your device — EPUB, PDF, MOBI, AZW3, FB2, comics (CBZ), Word documents, Markdown or plain text.
        Drag and drop works too.
      </p>
      <Button size="lg" className="mt-8 rounded-full px-6" onClick={onUpload}>
        <UploadIcon /> Upload books
      </Button>
    </div>
  )
}

function NewShelfDialog({ open, onClose, onCreate }: { open: boolean; onClose(): void; onCreate(name: string): void }) {
  const [name, setName] = useState('')
  useEffect(() => {
    if (open) setName('')
  }, [open])
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New shelf</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) onCreate(name.trim())
          }}
        >
          <Input autoFocus placeholder="e.g. Favourites, Sci-fi, To read" value={name} onChange={(e) => setName(e.target.value)} />
          <DialogFooter className="mt-4">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
