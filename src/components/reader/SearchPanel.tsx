import { LoaderCircleIcon, SearchIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'

export interface SearchHit {
  key: string
  section: number
  start: number
  end: number
  before: string
  match: string
  after: string
  chapter: string
}

interface Props {
  initial: string
  search(query: string, onHits: (hits: SearchHit[]) => void, signal: AbortSignal): Promise<void>
  onPick(hit: SearchHit): void
}

export function SearchPanel({ initial, search, onPick }: Props) {
  const [query, setQuery] = useState(initial)
  const [hits, setHits] = useState<SearchHit[]>([])
  const [busy, setBusy] = useState(false)
  const ctrl = useRef<AbortController | null>(null)

  useEffect(() => setQuery(initial), [initial])

  useEffect(() => {
    ctrl.current?.abort()
    const q = query.trim()
    setHits([])
    if (q.length < 2) return
    const c = new AbortController()
    ctrl.current = c
    const t = window.setTimeout(async () => {
      setBusy(true)
      try {
        await search(q, (more) => !c.signal.aborted && setHits((h) => [...h, ...more]), c.signal)
      } finally {
        if (!c.signal.aborted) setBusy(false)
      }
    }, 250)
    return () => {
      window.clearTimeout(t)
      c.abort()
      setBusy(false)
    }
  }, [query, search])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="px-4 pb-3">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search in this book" className="h-10 pl-9" />
          {busy && <LoaderCircleIcon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
        </div>
        {query.trim().length >= 2 && (
          <div className="mt-2 text-xs text-muted-foreground">
            {hits.length ? `${hits.length}${hits.length >= 300 ? '+' : ''} results` : busy ? 'Searching…' : 'No results'}
          </div>
        )}
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <ul className="px-2 pb-6">
          {hits.map((h) => (
            <li key={h.key}>
              <button className="w-full rounded-md px-3 py-2.5 text-left hover:bg-muted" onClick={() => onPick(h)}>
                <div className="truncate text-xs text-muted-foreground">{h.chapter}</div>
                <div className="mt-0.5 line-clamp-3 text-sm leading-snug">
                  …{h.before}
                  <mark className="rounded-sm bg-primary/20 px-0.5 text-foreground">{h.match}</mark>
                  {h.after}…
                </div>
              </button>
            </li>
          ))}
        </ul>
      </ScrollArea>
    </div>
  )
}
