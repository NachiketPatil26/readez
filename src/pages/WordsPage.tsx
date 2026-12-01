import { useLiveQuery } from 'dexie-react-hooks'
import { BrainIcon, LanguagesIcon, RotateCcwIcon, SearchIcon, Trash2Icon, Volume2Icon, XIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { MainNavBottom, PageHeader } from '@/components/MainNav'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { db, type VocabWord } from '@/lib/db'
import { lookup } from '@/lib/dictionary'
import { cn } from '@/lib/utils'
import { type Grade, nextLabel, schedule } from '@/lib/vocab'

const speak = (t: string) => {
  if (!('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(t))
}

/** Context sentence with the word itself blanked out (for the question side). */
function blank(context: string | undefined, word: string) {
  if (!context) return null
  const re = new RegExp(`\\b(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\w*)`, 'i')
  const parts = context.split(re)
  return parts.map((p, i) => (re.test(p) && i % 2 === 1 ? <span key={i} className="mx-0.5 inline-block w-16 border-b-2 border-primary/50 align-baseline" /> : <span key={i}>{p}</span>))
}

export function WordsPage() {
  const words = useLiveQuery(() => db.vocab.orderBy('createdAt').reverse().filter((w) => !w.deleted).toArray(), []) ?? []
  const [q, setQ] = useState('')
  const [reviewing, setReviewing] = useState(false)
  const due = useMemo(() => words.filter((w) => w.due <= Date.now()), [words])
  const visible = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? words.filter((w) => w.word.includes(s) || w.definition.toLowerCase().includes(s) || w.bookTitle?.toLowerCase().includes(s)) : words
  }, [q, words])
  const learned = words.filter((w) => w.interval >= 21).length

  return (
    <div className="min-h-full bg-background">
      <PageHeader>
        <ThemeToggle />
      </PageHeader>
      <main className="mx-auto max-w-4xl px-4 pt-6 pb-28 sm:px-6 md:pb-16">
        {reviewing ? (
          <Review cards={due} onDone={() => setReviewing(false)} />
        ) : (
          <>
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-3xl font-semibold tracking-tighter">Words</h1>
                <p className="mt-1 text-sm text-muted-foreground">Words you looked up while reading, ready to review as flashcards.</p>
              </div>
              <Button size="lg" className="rounded-full px-5" disabled={!due.length} onClick={() => setReviewing(true)}>
                <BrainIcon /> {due.length ? `Review ${due.length} ${due.length === 1 ? 'word' : 'words'}` : 'All caught up'}
              </Button>
            </div>

            <div className="mb-6 grid grid-cols-3 gap-3">
              {[
                { label: 'Saved', value: words.length },
                { label: 'Due today', value: due.length },
                { label: 'Learned', value: learned, hint: 'reviewed well for 3+ weeks' },
              ].map((t) => (
                <div key={t.label} className="rounded-xl border bg-card p-4">
                  <div className="text-xs text-muted-foreground">{t.label}</div>
                  <div className="mt-1 font-mono text-3xl font-medium tracking-tight tabular-nums">{t.value}</div>
                  {t.hint && <div className="mt-0.5 text-[0.65rem] text-muted-foreground">{t.hint}</div>}
                </div>
              ))}
            </div>

            {words.length === 0 ? (
              <div className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-16 text-center">
                <LanguagesIcon className="mb-3 size-9 text-muted-foreground/50" />
                <div className="font-medium">No saved words yet</div>
                <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                  While reading, select a word and tap <b>Save word</b> in the dictionary. It will show up here with the sentence you found it in.
                </p>
              </div>
            ) : (
              <>
                <div className="relative mb-3 max-w-sm">
                  <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your words" className="pl-9" />
                </div>
                <ul className="divide-y rounded-xl border bg-card">
                  {visible.map((w) => (
                    <li key={w.id} className="group flex items-start gap-3 p-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline gap-2">
                          <span className="text-lg font-semibold">{w.word}</span>
                          {w.pos && <span className="text-xs text-primary italic">{w.pos}</span>}
                          <button className="text-muted-foreground hover:text-foreground" onClick={() => speak(w.word)} aria-label="Pronounce">
                            <Volume2Icon className="size-3.5" />
                          </button>
                          <DueBadge w={w} />
                        </div>
                        <div className="mt-0.5 text-sm">{w.definition}</div>
                        {w.context && <div className="mt-1.5 line-clamp-2 text-sm text-muted-foreground italic">“{w.context}”</div>}
                        {w.bookTitle && <div className="mt-1 text-[0.7rem] text-muted-foreground">from {w.bookTitle}</div>}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className="opacity-0 group-hover:opacity-100"
                        onClick={() => void db.vocab.update(w.id, { deleted: true, updatedAt: Date.now() })}
                        aria-label={`Remove ${w.word}`}
                      >
                        <Trash2Icon />
                      </Button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </main>
      <MainNavBottom />
    </div>
  )
}

function DueBadge({ w }: { w: VocabWord }) {
  const days = Math.ceil((w.due - Date.now()) / 86_400_000)
  return (
    <span className={cn('ml-auto rounded-full px-2 py-0.5 text-[0.65rem]', days <= 0 ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground')}>
      {days <= 0 ? 'due' : days === 1 ? 'tomorrow' : `in ${days} days`}
    </span>
  )
}

function Review({ cards, onDone }: { cards: VocabWord[]; onDone(): void }) {
  const [queue, setQueue] = useState(() => [...cards].sort(() => Math.random() - 0.5))
  const [flipped, setFlipped] = useState(false)
  const [done, setDone] = useState(0)
  const [extra, setExtra] = useState<string | null>(null)
  const total = cards.length
  const card = queue[0]

  useEffect(() => {
    setExtra(null)
    if (!card) return
    void lookup(card.word).then((r) => {
      const g = r[r.length - 1]?.groups[0]
      const ex = g?.senses.find((s) => s.examples.length)?.examples[0]
      setExtra(ex ?? null)
    })
  }, [card])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ') {
        e.preventDefault()
        setFlipped(true)
      }
      if (flipped && ['1', '2', '3', '4'].includes(e.key)) grade((['again', 'hard', 'good', 'easy'] as Grade[])[Number(e.key) - 1])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const grade = (g: Grade) => {
    if (!card) return
    void db.vocab.update(card.id, schedule(card, g))
    setFlipped(false)
    setQueue((q) => (g === 'again' ? [...q.slice(1), { ...card, ...schedule(card, g) }] : q.slice(1)))
    if (g !== 'again') setDone((d) => d + 1)
  }

  if (!card)
    return (
      <div className="flex flex-col items-center py-20 text-center">
        <div className="grid size-16 place-items-center rounded-full bg-primary/12 text-3xl">🎉</div>
        <h2 className="mt-4 text-2xl font-semibold">Session complete</h2>
        <p className="mt-1 text-sm text-muted-foreground">You reviewed {done} {done === 1 ? 'word' : 'words'}. Come back tomorrow for the next ones.</p>
        <Button className="mt-6" onClick={onDone}>
          Back to words
        </Button>
      </div>
    )

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon-sm" onClick={onDone} aria-label="End review">
          <XIcon />
        </Button>
        <Progress value={(done / Math.max(1, total)) * 100} className="h-1.5" />
        <span className="text-xs text-muted-foreground tabular-nums">
          {done}/{total}
        </span>
      </div>
      <button
        onClick={() => setFlipped(true)}
        className="relative flex min-h-80 flex-col items-center justify-center rounded-3xl border bg-card px-8 py-10 text-center shadow-sm transition-shadow hover:shadow-md"
      >
        <div className="text-4xl font-semibold tracking-tighter">{card.word}</div>
        {card.context && !flipped && <p className="mt-6 text-base leading-relaxed text-muted-foreground">{blank(card.context, card.word)}</p>}
        {!flipped && <div className="absolute bottom-4 text-xs text-muted-foreground">Tap or press Space to reveal</div>}
        {flipped && (
          <div className="mt-5 flex flex-col items-center gap-3">
            {card.pos && <div className="text-xs text-primary italic">{card.pos}</div>}
            <div className="text-lg leading-snug">{card.definition}</div>
            {card.context && <p className="text-sm text-muted-foreground italic">“{card.context}”</p>}
            {extra && <p className="text-xs text-muted-foreground">e.g. “{extra}”</p>}
            {card.bookTitle && <div className="text-[0.7rem] text-muted-foreground">from {card.bookTitle}</div>}
          </div>
        )}
      </button>
      {flipped ? (
        <div className="grid grid-cols-4 gap-2">
          {(
            [
              { g: 'again', label: 'Again', cls: 'border-destructive/40 text-destructive hover:bg-destructive/10' },
              { g: 'hard', label: 'Hard', cls: '' },
              { g: 'good', label: 'Good', cls: 'border-primary/40 text-primary hover:bg-primary/10' },
              { g: 'easy', label: 'Easy', cls: '' },
            ] as { g: Grade; label: string; cls: string }[]
          ).map((b, i) => (
            <Button key={b.g} variant="outline" className={cn('h-auto flex-col gap-0 py-2', b.cls)} onClick={() => grade(b.g)}>
              <span className="font-medium">{b.label}</span>
              <span className="text-[0.65rem] text-muted-foreground">
                {nextLabel(card, b.g)} · {i + 1}
              </span>
            </Button>
          ))}
        </div>
      ) : (
        <Button variant="secondary" size="lg" onClick={() => setFlipped(true)}>
          <RotateCcwIcon /> Show answer
        </Button>
      )}
    </div>
  )
}
