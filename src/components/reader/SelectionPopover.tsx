import {
  BookmarkPlusIcon,
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  ImageIcon,
  LoaderCircleIcon,
  SearchIcon,
  StickyNoteIcon,
  Trash2Icon,
  Volume2Icon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import type { HighlightColor } from '@/lib/db'
import { DictionaryOfflineError, type DictEntry, downloadDictionary, lookup, normalizeWord } from '@/lib/dictionary'
import { LANGUAGES, translate, type WikiSummary, wikiSummary } from '@/lib/lookup'
import { openExternal } from '@/lib/platform'
import { cn } from '@/lib/utils'
import { saveWord } from '@/lib/vocab'
import { useSettings } from '@/stores/settings'

export interface SelectionInfo {
  text: string
  rect: { left: number; top: number; width: number; height: number }
  /** the sentence around the selection */
  context?: string
  /** set when the popover is about an existing highlight */
  annotationId?: string
  color?: HighlightColor
}

interface Props {
  selection: SelectionInfo | null
  book?: { id: string; title: string }
  onClose(): void
  onHighlight(color: HighlightColor): void
  onNote(): void
  onDelete(): void
  onSearch(text: string): void
  onQuote(text: string): void
}

const COLORS: HighlightColor[] = ['yellow', 'green', 'blue', 'pink']
type Tab = 'define' | 'translate' | 'wiki'

export function isSingleWord(text: string) {
  const w = normalizeWord(text)
  return !!w && w.length <= 40 && !/\s/.test(w)
}

function DefineView({ word, context, book }: { word: string; context?: string; book?: Props['book'] }) {
  const [entries, setEntries] = useState<DictEntry[] | null>(null)
  const [offline, setOffline] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    let alive = true
    setEntries(null)
    setOffline(false)
    setSaved(false)
    lookup(word)
      .then((r) => alive && setEntries(r))
      .catch((e) => {
        if (!alive) return
        if (e instanceof DictionaryOfflineError) setOffline(true)
        setEntries([])
      })
    return () => {
      alive = false
    }
  }, [word])

  const speak = (text: string) => {
    if (!('speechSynthesis' in window)) return
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
  }

  if (entries === null)
    return (
      <div className="flex flex-col gap-2 p-4">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-4/5" />
      </div>
    )
  if (offline)
    return (
      <div className="flex flex-col gap-2 p-4 text-sm text-muted-foreground">
        <span>
          You're offline, and the dictionary hasn't been saved to this device yet. It downloads automatically the next time
          you're online.
        </span>
        {navigator.onLine && (
          <Button size="sm" variant="outline" className="self-start" onClick={() => void downloadDictionary()}>
            Save dictionary for offline use
          </Button>
        )}
      </div>
    )
  if (!entries.length)
    return (
      <div className="p-4 text-sm text-muted-foreground">
        No definition found for <span className="font-medium text-foreground">“{normalizeWord(word)}”</span>. Try Wiki.
      </div>
    )
  const main = entries[entries.length - 1]
  return (
    <ScrollArea className="max-h-[min(320px,42vh)]">
      <div className="flex flex-col gap-4 p-4">
        {entries.map((entry) => (
          <div key={entry.word}>
            <div className="flex items-center gap-1">
              <span className="text-xl font-semibold">{entry.word}</span>
              <Button variant="ghost" size="icon-xs" className="text-muted-foreground" onClick={() => speak(entry.word)} aria-label="Pronounce">
                <Volume2Icon />
              </Button>
              {entry === entries[0] && (
                <Button
                  variant={saved ? 'secondary' : 'ghost'}
                  size="xs"
                  className="ml-auto text-muted-foreground"
                  onClick={async () => {
                    const g = main.groups[0]
                    const r = await saveWord({
                      word: main.word,
                      definition: g?.senses[0]?.definition ?? '',
                      pos: g?.label,
                      context,
                      bookId: book?.id,
                      bookTitle: book?.title,
                    })
                    setSaved(true)
                    toast.success(r.duplicate ? `“${main.word}” is already in your vocabulary` : `“${main.word}” saved to vocabulary`)
                  }}
                >
                  {saved ? <CheckIcon /> : <BookmarkPlusIcon />} {saved ? 'Saved' : 'Save word'}
                </Button>
              )}
            </div>
            {entry.groups.map((g) => (
              <div key={g.pos} className="mt-2">
                <div className="text-xs font-medium text-primary italic">{g.label}</div>
                <ol className="mt-1 flex list-decimal flex-col gap-1.5 pl-5 text-sm marker:text-muted-foreground">
                  {g.senses.slice(0, 4).map((s, i) => (
                    <li key={i} className="leading-snug">
                      {s.definition}
                      {s.examples[0] && <div className="mt-0.5 text-[0.8rem] text-muted-foreground italic">“{s.examples[0]}”</div>}
                      {s.synonyms.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {s.synonyms.slice(0, 4).map((syn) => (
                            <span key={syn} className="rounded-full bg-muted px-2 py-px text-[0.7rem] text-muted-foreground">
                              {syn}
                            </span>
                          ))}
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        ))}
        <div className="text-[0.65rem] text-muted-foreground/70">Offline dictionary · WordNet 3.1, Princeton University</div>
      </div>
    </ScrollArea>
  )
}

function TranslateView({ text }: { text: string }) {
  const to = useSettings((s) => s.translateTo)
  const set = useSettings((s) => s.set)
  const [out, setOut] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const c = new AbortController()
    setOut(null)
    setErr(null)
    translate(text, to, c.signal)
      .then(setOut)
      .catch((e) => !c.signal.aborted && setErr(e instanceof Error ? e.message : 'Translation failed'))
    return () => c.abort()
  }, [text, to])
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">Translate to</span>
        <Select value={to} onValueChange={(v) => set({ translateTo: v })}>
          <SelectTrigger size="sm" className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGUAGES.map((l) => (
              <SelectItem key={l.code} value={l.code}>
                {l.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {err ? (
        <p className="text-sm text-muted-foreground">{err}. Translation needs an internet connection.</p>
      ) : out === null ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircleIcon className="size-4 animate-spin" /> Translating…
        </div>
      ) : (
        <p className="max-h-48 overflow-y-auto text-[0.95rem] leading-relaxed select-text">{out}</p>
      )}
      <div className="text-[0.65rem] text-muted-foreground/70">Online · MyMemory. Only the selected text is sent.</div>
    </div>
  )
}

function WikiView({ text }: { text: string }) {
  const [data, setData] = useState<WikiSummary | null | undefined>(undefined)
  const [err, setErr] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    setData(undefined)
    setErr(false)
    wikiSummary(text.replace(/[“”"'’.,;:!?()]/g, '').trim(), 'en', c.signal)
      .then(setData)
      .catch(() => !c.signal.aborted && setErr(true))
    return () => c.abort()
  }, [text])
  if (err) return <p className="p-4 text-sm text-muted-foreground">Couldn't reach Wikipedia. Check your internet connection.</p>
  if (data === undefined)
    return (
      <div className="flex gap-3 p-4">
        <Skeleton className="size-14 shrink-0 rounded-md" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-3 w-5/6" />
        </div>
      </div>
    )
  if (!data) return <p className="p-4 text-sm text-muted-foreground">No Wikipedia article for “{text}”.</p>
  return (
    <ScrollArea className="max-h-[min(320px,42vh)]">
      <div className="flex flex-col gap-2 p-4">
        <div className="flex gap-3">
          {data.thumbnail && <img src={data.thumbnail} alt="" className="size-16 shrink-0 rounded-md object-cover" />}
          <div>
            <div className="text-lg leading-tight font-semibold">{data.title}</div>
            {data.description && <div className="mt-0.5 text-xs text-muted-foreground">{data.description}</div>}
          </div>
        </div>
        <p className="text-sm leading-relaxed">{data.extract}</p>
        <Button variant="link" size="sm" className="self-start px-0" onClick={() => void openExternal(data.url)}>
          Read on Wikipedia <ExternalLinkIcon />
        </Button>
      </div>
    </ScrollArea>
  )
}

export function SelectionPopover({ selection, book, onClose, onHighlight, onNote, onDelete, onSearch, onQuote }: Props) {
  const text = selection?.text ?? ''
  const word = selection && isSingleWord(text) ? text : null
  const short = text.split(/\s+/).length <= 6
  const [tab, setTab] = useState<Tab | null>(null)

  useEffect(() => {
    // single words open straight to the dictionary; other selections show the toolbar only
    setTab(word && !selection?.annotationId ? 'define' : null)
  }, [word, selection?.annotationId, selection?.text])

  const tabs: { id: Tab; label: string; show: boolean }[] = [
    { id: 'define', label: 'Define', show: !!word },
    { id: 'translate', label: 'Translate', show: true },
    { id: 'wiki', label: 'Wiki', show: short },
  ]

  return (
    <Popover open={!!selection} onOpenChange={(o) => !o && onClose()}>
      {selection && (
        <PopoverAnchor asChild>
          <div
            className="pointer-events-none fixed"
            style={{ left: selection.rect.left, top: selection.rect.top, width: selection.rect.width, height: selection.rect.height }}
          />
        </PopoverAnchor>
      )}
      <PopoverContent
        side="bottom"
        align="center"
        sideOffset={10}
        collisionPadding={12}
        className="w-[min(390px,calc(100vw-24px))] gap-0 overflow-hidden p-0"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {/* action bar */}
        <div className="flex items-center gap-0.5 p-1.5">
          <div className="flex items-center gap-1.5 px-1.5">
            {COLORS.map((c) => (
              <button
                key={c}
                onClick={() => onHighlight(c)}
                className={cn(
                  'size-6 rounded-full ring-offset-2 ring-offset-popover transition-transform hover:scale-110',
                  `bk-hl-${c}`,
                  selection?.color === c && 'ring-2 ring-foreground/60',
                )}
                aria-label={`Highlight ${c}`}
              />
            ))}
          </div>
          <Separator orientation="vertical" className="mx-1 h-6" />
          <Button variant="ghost" size="icon-sm" onClick={onNote} aria-label="Add note" title="Note">
            <StickyNoteIcon />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            title="Copy"
            onClick={() => {
              void navigator.clipboard?.writeText(text)
              toast('Copied')
              onClose()
            }}
            aria-label="Copy"
          >
            <CopyIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => onQuote(text)} aria-label="Make a quote card" title="Quote card">
            <ImageIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={() => onSearch(text)} aria-label="Search in book" title="Search in book">
            <SearchIcon />
          </Button>
          {selection?.annotationId && (
            <Button variant="ghost" size="icon-sm" className="ml-auto text-destructive" onClick={onDelete} aria-label="Delete highlight">
              <Trash2Icon />
            </Button>
          )}
        </div>
        <Separator />
        {/* lookup tabs */}
        <div className="flex gap-1 px-2 pt-2">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => setTab((cur) => (cur === t.id ? null : t.id))}
                className={cn(
                  'h-7 rounded-full px-3 text-xs font-medium transition-colors',
                  tab === t.id ? 'bg-primary/12 text-primary' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {t.label}
              </button>
            ))}
        </div>
        {tab === 'define' && word && <DefineView word={word} context={selection?.context} book={book} />}
        {tab === 'translate' && <TranslateView text={text} />}
        {tab === 'wiki' && <WikiView text={text} />}
        {!tab && <div className="h-2" />}
      </PopoverContent>
    </Popover>
  )
}
