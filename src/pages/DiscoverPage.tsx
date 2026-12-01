import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CheckIcon,
  DownloadIcon,
  ExternalLinkIcon,
  FolderOpenIcon,
  GlobeIcon,
  LoaderCircleIcon,
  PlusIcon,
  SearchIcon,
  SparklesIcon,
  Trash2Icon,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { MainNavBottom, PageHeader } from '@/components/MainNav'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { db } from '@/lib/db'
import { openExternal } from '@/lib/platform'
import { fetchOpds, getBook, type OpdsFeed, SE_TAGS, seNewReleases, seSearch, type StoreBook } from '@/lib/store'
import { cn } from '@/lib/utils'
import { useSettings } from '@/stores/settings'

type Source = { kind: 'se' } | { kind: 'opds'; id: string; url: string; name: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

export function DiscoverPage() {
  const catalogs = useSettings((s) => s.catalogs)
  const set = useSettings((s) => s.set)
  const [source, setSource] = useState<Source>({ kind: 'se' })
  const [adding, setAdding] = useState(false)

  return (
    <div className="min-h-full bg-background">
      <PageHeader>
        <ThemeToggle />
      </PageHeader>
      <main className="mx-auto max-w-7xl 2xl:max-w-[1680px] px-4 pt-6 pb-28 sm:px-6 md:pb-16">
        <div className="mb-6 flex flex-col gap-1">
          <h1 className="text-3xl font-semibold tracking-tighter">Discover</h1>
          <p className="text-sm text-muted-foreground">Thousands of free, beautifully made public-domain books. One tap to add them to your library.</p>
        </div>

        <div className="scrollbar-none -mx-4 mb-6 flex items-center gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <SourceChip active={source.kind === 'se'} onClick={() => setSource({ kind: 'se' })} icon={SparklesIcon}>
            Standard Ebooks
          </SourceChip>
          {catalogs.map((c) => (
            <SourceChip
              key={c.id}
              active={source.kind === 'opds' && source.id === c.id}
              onClick={() => setSource({ kind: 'opds', ...c })}
              icon={FolderOpenIcon}
              onRemove={() => {
                set({ catalogs: catalogs.filter((x) => x.id !== c.id) })
                if (source.kind === 'opds' && source.id === c.id) setSource({ kind: 'se' })
              }}
            >
              {c.name}
            </SourceChip>
          ))}
          <Button variant="ghost" size="sm" className="shrink-0 rounded-full text-muted-foreground" onClick={() => setAdding(true)}>
            <PlusIcon /> Add catalog
          </Button>
        </div>

        {source.kind === 'se' ? <StandardEbooks /> : <OpdsBrowser key={source.id} root={source.url} name={source.name} />}
      </main>
      <MainNavBottom />
      <AddCatalogDialog
        open={adding}
        onClose={() => setAdding(false)}
        onAdd={(name, url) => {
          const id = crypto.randomUUID()
          set({ catalogs: [...catalogs, { id, name, url }] })
          setSource({ kind: 'opds', id, name, url })
          setAdding(false)
        }}
      />
    </div>
  )
}

function SourceChip({
  active,
  onClick,
  children,
  icon: Icon,
  onRemove,
}: {
  active: boolean
  onClick(): void
  children: React.ReactNode
  icon: typeof GlobeIcon
  onRemove?(): void
}) {
  return (
    <span className="group relative shrink-0">
      <button
        onClick={onClick}
        className={cn(
          'flex h-9 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors',
          active ? 'border-transparent bg-primary/12 text-primary' : 'bg-background text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <Icon className="size-4" />
        {children}
      </button>
      {onRemove && (
        <button
          onClick={onRemove}
          className="absolute -top-1 -right-1 hidden size-5 place-items-center rounded-full bg-foreground text-background group-hover:grid"
          aria-label="Remove catalog"
        >
          <Trash2Icon className="size-3" />
        </button>
      )}
    </span>
  )
}

/** Shared state: which store books are already in the library, and in-flight downloads. */
function useGetter() {
  const books = useLiveQuery(() => db.books.filter((b) => !b.deleted).toArray(), []) ?? []
  const [busy, setBusy] = useState<Set<string>>(new Set())
  const [got, setGot] = useState<Map<string, string>>(new Map())
  const navigate = useNavigate()
  const owned = useCallback(
    (b: StoreBook) => got.get(b.id) ?? books.find((x) => norm(x.title) === norm(b.title) && (!b.author || norm(x.author).includes(norm(b.author).slice(0, 8))))?.id,
    [books, got],
  )
  const get = async (b: StoreBook) => {
    setBusy((s) => new Set(s).add(b.id))
    try {
      const { book, duplicate } = await getBook(b)
      setGot((m) => new Map(m).set(b.id, book.id))
      toast.success(duplicate ? 'Already in your library' : `“${book.title}” added`, {
        action: { label: 'Read', onClick: () => navigate(`/read/${book.id}`) },
      })
    } catch (e) {
      toast.error(`Couldn't download “${b.title}”`, { description: e instanceof Error ? e.message : undefined })
    } finally {
      setBusy((s) => {
        const n = new Set(s)
        n.delete(b.id)
        return n
      })
    }
  }
  return { owned, get, busy, open: (id: string) => navigate(`/read/${id}`) }
}

function StandardEbooks() {
  const [query, setQuery] = useState('')
  const [submitted, setSubmitted] = useState('')
  const [tag, setTag] = useState<string | null>(null)
  const [fresh, setFresh] = useState<StoreBook[] | null>(null)
  const [results, setResults] = useState<StoreBook[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(true)
  const g = useGetter()

  useEffect(() => {
    seNewReleases()
      .then(setFresh)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [])

  useEffect(() => {
    if (!submitted && !tag) return setResults(null)
    let alive = true
    setResults(null)
    setPage(1)
    seSearch(submitted, tag ?? undefined, 1)
      .then((r) => {
        if (!alive) return
        setResults(r)
        setMore(r.length >= 24)
      })
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [submitted, tag])

  const loadMore = async () => {
    const next = page + 1
    const r = await seSearch(submitted, tag ?? undefined, next)
    setResults((cur) => [...(cur ?? []), ...r])
    setPage(next)
    setMore(r.length >= 24)
  }

  return (
    <div className="flex flex-col gap-8">
      <form
        className="relative max-w-xl"
        onSubmit={(e) => {
          e.preventDefault()
          setSubmitted(query.trim())
        }}
      >
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles and authors — e.g. Austen, Sherlock, Dostoevsky" className="h-11 rounded-full pl-11 text-base" />
      </form>
      <div className="scrollbar-none -mx-4 -mt-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        {SE_TAGS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTag((cur) => (cur === t.id ? null : t.id))}
            className={cn(
              'h-8 shrink-0 rounded-full px-3.5 text-sm transition-colors',
              tag === t.id ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Couldn't reach Standard Ebooks ({error}). Check your internet connection and try again.
        </div>
      )}

      {results !== null || submitted || tag ? (
        <section>
          <h2 className="mb-4 font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">
            {submitted ? `Results for “${submitted}”` : SE_TAGS.find((t) => t.id === tag)?.label}
            {tag && submitted && ` · ${SE_TAGS.find((t) => t.id === tag)?.label}`}
          </h2>
          <BookGrid books={results} g={g} />
          {results && results.length > 0 && more && (
            <div className="mt-8 flex justify-center">
              <Button variant="outline" onClick={() => void loadMore()}>
                Load more
              </Button>
            </div>
          )}
        </section>
      ) : (
        <section>
          <h2 className="mb-4 font-mono text-xs font-medium tracking-wider text-muted-foreground uppercase">New releases</h2>
          <BookGrid books={fresh} g={g} />
        </section>
      )}
      <p className="text-xs text-muted-foreground">
        Books from{' '}
        <button className="underline underline-offset-2" onClick={() => void openExternal('https://standardebooks.org')}>
          Standard Ebooks
        </button>{' '}
        — free, carefully produced public-domain ebooks.
      </p>
    </div>
  )
}

function BookGrid({ books, g }: { books: StoreBook[] | null; g: ReturnType<typeof useGetter> }) {
  if (!books)
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-x-5 gap-y-8">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <Skeleton className="aspect-[2/3] w-full rounded-[4px]" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ))}
      </div>
    )
  if (!books.length) return <p className="py-12 text-center text-sm text-muted-foreground">Nothing found.</p>
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(130px,1fr))] gap-x-5 gap-y-8 sm:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]">
      {books.map((b) => (
        <StoreCard key={b.id} book={b} g={g} />
      ))}
    </div>
  )
}

function StoreCard({ book, g }: { book: StoreBook; g: ReturnType<typeof useGetter> }) {
  const ownedId = g.owned(book)
  const busy = g.busy.has(book.id)
  return (
    <div className="group flex min-w-0 flex-col">
      <div className="relative aspect-[2/3] overflow-hidden rounded-[4px] bg-muted shadow-[0_1px_2px_rgb(0_0_0/0.12),0_6px_16px_-6px_rgb(0_0_0/0.28)] ring-1 ring-black/5">
        {book.cover ? (
          <img src={book.cover} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" />
        ) : (
          <div className="grid size-full place-items-center p-3 text-center text-sm text-muted-foreground">{book.title}</div>
        )}
      </div>
      <div className="mt-2.5 line-clamp-2 text-[0.85rem] leading-snug font-medium" title={book.summary}>
        {book.title}
      </div>
      <div className="mt-0.5 truncate text-xs text-muted-foreground">{book.author}</div>
      <div className="mt-2 flex items-center gap-1">
        {ownedId ? (
          <Button size="sm" variant="secondary" className="h-7 flex-1 rounded-full" onClick={() => g.open(ownedId)}>
            <BookOpenIcon /> Read
          </Button>
        ) : book.download ? (
          <Button size="sm" className="h-7 flex-1 rounded-full" disabled={busy} onClick={() => void g.get(book)}>
            {busy ? <LoaderCircleIcon className="animate-spin" /> : <DownloadIcon />} {busy ? 'Adding…' : 'Get — Free'}
          </Button>
        ) : null}
        {ownedId && <CheckIcon className="size-4 text-primary" />}
        {book.page && (
          <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => void openExternal(book.page!)} aria-label="Open book page">
            <ExternalLinkIcon />
          </Button>
        )}
      </div>
    </div>
  )
}

function OpdsBrowser({ root, name }: { root: string; name: string }) {
  const [stack, setStack] = useState<string[]>([root])
  const [feed, setFeed] = useState<OpdsFeed | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const g = useGetter()
  const url = stack[stack.length - 1]

  useEffect(() => {
    let alive = true
    setFeed(null)
    setError(null)
    fetchOpds(url)
      .then((f) => alive && setFeed(f))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      alive = false
    }
  }, [url])

  const navs = feed?.entries.filter((e) => e.navigate) ?? []
  const books = feed?.entries.filter((e) => !e.navigate) ?? []

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        {stack.length > 1 && (
          <Button variant="ghost" size="sm" onClick={() => setStack((s) => s.slice(0, -1))}>
            <ArrowLeftIcon /> Back
          </Button>
        )}
        <h2 className="text-xl font-semibold">{feed?.title ?? name}</h2>
        {feed?.search && (
          <form
            className="relative ml-auto w-full max-w-xs"
            onSubmit={(e) => {
              e.preventDefault()
              if (q.trim()) setStack((s) => [...s, feed.search!.replace('{searchTerms}', encodeURIComponent(q.trim()))])
            }}
          >
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search this catalog" className="h-9 rounded-full pl-9" />
          </form>
        )}
      </div>
      {error ? (
        <div className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
          Couldn't open this catalog: {error}
        </div>
      ) : !feed ? (
        <BookGrid books={null} g={g} />
      ) : (
        <>
          {navs.length > 0 && (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-2">
              {navs.map((n) => (
                <button
                  key={n.id}
                  onClick={() => setStack((s) => [...s, n.navigate!])}
                  className="flex items-start gap-3 rounded-xl border bg-card p-3 text-left transition-colors hover:bg-muted"
                >
                  <FolderOpenIcon className="mt-0.5 size-4 shrink-0 text-primary" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{n.title}</span>
                    {n.summary && <span className="line-clamp-2 text-xs text-muted-foreground">{n.summary}</span>}
                  </span>
                </button>
              ))}
            </div>
          )}
          {books.length > 0 && <BookGrid books={books} g={g} />}
          {feed.next && (
            <div className="flex justify-center">
              <Button variant="outline" onClick={() => setStack((s) => [...s.slice(0, -1), feed.next!])}>
                Next page
              </Button>
            </div>
          )}
          {!navs.length && !books.length && <p className="py-12 text-center text-sm text-muted-foreground">This catalog is empty.</p>}
        </>
      )}
    </div>
  )
}

function AddCatalogDialog({ open, onClose, onAdd }: { open: boolean; onClose(): void; onAdd(name: string, url: string): void }) {
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    if (open) {
      setName('')
      setUrl('')
    }
  }, [open])
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add an OPDS catalog</DialogTitle>
          <DialogDescription>
            Connect a book catalog such as your Calibre content server, a library, or any OPDS feed.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!/^https?:\/\//.test(url)) return toast.error('Enter a full address starting with http:// or https://')
            setChecking(true)
            try {
              const f = await fetchOpds(url)
              onAdd(name.trim() || f.title, url)
            } catch (err) {
              toast.error("Couldn't open that catalog", { description: err instanceof Error ? err.message : undefined })
            } finally {
              setChecking(false)
            }
          }}
        >
          <Input placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} />
          <Input placeholder="https://example.com/opds" value={url} onChange={(e) => setUrl(e.target.value)} inputMode="url" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!url || checking}>
              {checking && <LoaderCircleIcon className="animate-spin" />} Add catalog
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
