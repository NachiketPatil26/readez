import { useLiveQuery } from 'dexie-react-hooks'
import { FlameIcon, MinusIcon, PlusIcon, TableIcon, BarChart3Icon } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { BookCover } from '@/components/library/BookCover'
import { MainNavBottom, PageHeader } from '@/components/MainNav'
import { ThemeToggle } from '@/components/ThemeToggle'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { db } from '@/lib/db'
import { dayKey, formatDuration, summarize } from '@/lib/stats'
import { cn } from '@/lib/utils'
import { useSettings } from '@/stores/settings'

const RANGE = 30

/** Width of an element, kept in sync with resizes (so SVG text stays a real 10–11px). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

export function StatsPage() {
  const rows = useLiveQuery(() => db.days.toArray(), []) ?? []
  const books = useLiveQuery(() => db.books.filter((b) => !b.deleted).toArray(), []) ?? []
  const dailyGoal = useSettings((s) => s.dailyGoalMinutes)
  const yearlyGoal = useSettings((s) => s.yearlyGoal)
  const set = useSettings((s) => s.set)
  const sum = useMemo(() => summarize(rows), [rows])
  const year = new Date().getFullYear()
  const finished = books.filter((b) => b.finished && new Date(b.finishedAt ?? b.updatedAt).getFullYear() === year)
  const yearSeconds = rows.filter((r) => r.date.startsWith(String(year))).reduce((a, r) => a + r.seconds, 0)
  const todayMin = Math.round(sum.todaySeconds / 60)

  // per-book time, for "most read"
  const perBook = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of rows) m.set(r.bookId, (m.get(r.bookId) ?? 0) + r.seconds)
    return [...m.entries()]
      .map(([id, s]) => ({ book: books.find((b) => b.id === id), seconds: s }))
      .filter((x) => x.book)
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 5)
  }, [rows, books])

  return (
    <div className="min-h-full bg-background">
      <PageHeader>
        <ThemeToggle />
      </PageHeader>
      <main className="mx-auto max-w-5xl px-4 pt-6 pb-28 sm:px-6 md:pb-16">
        <h1 className="text-3xl font-semibold tracking-tighter">Reading stats</h1>
        <p className="mt-1 text-sm text-muted-foreground">Time is counted while a book is open and you're actively reading.</p>

        {/* headline tiles */}
        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Today" value={`${todayMin} min`} sub={`Goal ${dailyGoal} min`}>
            <Progress value={Math.min(100, (todayMin / Math.max(1, dailyGoal)) * 100)} className="mt-3 h-1.5" />
          </Tile>
          <Tile
            label="Streak"
            value={`${sum.streak} ${sum.streak === 1 ? 'day' : 'days'}`}
            sub={`Longest ${sum.longestStreak} ${sum.longestStreak === 1 ? 'day' : 'days'}`}
            icon={<FlameIcon className={cn('size-4', sum.streak > 0 ? 'text-primary' : 'text-muted-foreground')} />}
          />
          <Tile label={`Time read in ${year}`} value={formatDuration(yearSeconds)} sub={`${sum.totalPages.toLocaleString()} pages all-time`} />
          <Tile label={`Books finished in ${year}`} value={`${finished.length} / ${yearlyGoal}`} sub="Yearly goal">
            <Progress value={Math.min(100, (finished.length / Math.max(1, yearlyGoal)) * 100)} className="mt-3 h-1.5" />
          </Tile>
        </div>

        <DailyChart byDate={sum.byDate} goal={dailyGoal} />

        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="text-sm font-semibold">Goals</h2>
            <div className="mt-4 flex flex-col gap-4">
              <GoalRow label="Daily reading" value={dailyGoal} unit="min" step={5} min={5} max={240} onChange={(v) => set({ dailyGoalMinutes: v })} />
              <GoalRow label={`Books in ${year}`} value={yearlyGoal} unit="books" step={1} min={1} max={365} onChange={(v) => set({ yearlyGoal: v })} />
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              Your pace: {sum.secondsPerPage ? `about ${Math.round(sum.secondsPerPage)} s per page` : 'read a few pages to measure it'}. ReadEz uses it for “time left in chapter”.
            </p>
          </section>
          <section className="rounded-2xl border bg-card p-5">
            <h2 className="text-sm font-semibold">Most read</h2>
            {perBook.length ? (
              <ul className="mt-3 flex flex-col gap-3">
                {perBook.map(({ book, seconds }) => (
                  <li key={book!.id}>
                    <Link to={`/read/${book!.id}`} className="flex items-center gap-3 rounded-lg p-1 hover:bg-muted">
                      <BookCover book={book!} className="w-9 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium">{book!.title}</div>
                        <div className="truncate text-xs text-muted-foreground">{book!.author}</div>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums">{formatDuration(seconds)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted-foreground">Open a book and start reading — your time will show up here.</p>
            )}
          </section>
        </div>

        {finished.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-3 text-sm font-semibold">Finished in {year}</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(90px,1fr))] gap-4">
              {finished.map((b) => (
                <Link key={b.id} to={`/read/${b.id}`} title={b.title}>
                  <BookCover book={b} />
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
      <MainNavBottom />
    </div>
  )
}

function Tile({ label, value, sub, icon, children }: { label: string; value: string; sub?: string; icon?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <div className="flex items-center justify-between text-xs text-muted-foreground">
        {label}
        {icon}
      </div>
      <div className="mt-1.5 font-mono text-2xl font-medium tracking-tight tabular-nums sm:text-3xl">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted-foreground">{sub}</div>}
      {children}
    </div>
  )
}

function GoalRow({ label, value, unit, step, min, max, onChange }: { label: string; value: number; unit: string; step: number; min: number; max: number; onChange(v: number): void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon-sm" onClick={() => onChange(Math.max(min, value - step))} aria-label={`Decrease ${label}`}>
          <MinusIcon />
        </Button>
        <span className="w-20 text-center text-sm tabular-nums">
          {value} {unit}
        </span>
        <Button variant="outline" size="icon-sm" onClick={() => onChange(Math.min(max, value + step))} aria-label={`Increase ${label}`}>
          <PlusIcon />
        </Button>
      </div>
    </div>
  )
}

/** Minutes read per day — single-series bars, goal reference line, hover tooltip, table view. */
function DailyChart({ byDate, goal }: { byDate: Map<string, number>; goal: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const [table, setTable] = useState(false)
  const [box, boxWidth] = useWidth<HTMLDivElement>()
  // phones show two weeks so bars stay tappable; wider screens show a month
  const range = boxWidth && boxWidth < 520 ? 14 : RANGE
  const days = useMemo(() => {
    const out: { key: string; label: string; minutes: number; date: Date }[] = []
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      const key = dayKey(d)
      out.push({ key, date: d, label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), minutes: Math.round((byDate.get(key) ?? 0) / 60) })
    }
    return out
  }, [byDate, range])
  const max = Math.max(goal * 1.15, ...days.map((d) => d.minutes), 10)
  const W = Math.max(280, boxWidth || 720)
  const H = boxWidth && boxWidth < 520 ? 170 : 200
  const padL = 34
  const padB = 22
  const plotW = W - padL
  const plotH = H - padB - 8
  const slot = plotW / days.length
  const barW = Math.max(4, Math.min(14, slot - 6))
  const y = (m: number) => 8 + plotH - (m / max) * plotH
  const ticks = [0, Math.round(max / 2), Math.round(max)]
  const total = days.reduce((a, d) => a + d.minutes, 0)
  const active = days.filter((d) => d.minutes > 0).length

  return (
    <section className="mt-6 rounded-2xl border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold">Minutes read per day</h2>
          <p className="text-xs text-muted-foreground">
            Last {range} days · {formatDuration(total * 60)} total · {active} reading {active === 1 ? 'day' : 'days'}
          </p>
        </div>
        <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => setTable((t) => !t)}>
          {table ? <BarChart3Icon /> : <TableIcon />} {table ? 'Chart' : 'Table'}
        </Button>
      </div>
      {table ? (
        <div className="mt-4 max-h-72 overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-normal">Date</th>
                <th className="py-1 text-right font-normal">Minutes</th>
              </tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.key} className="border-t">
                  <td className="py-1.5">{d.date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                  <td className="py-1.5 text-right tabular-nums">{d.minutes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={box} className="relative mt-4">
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block w-full" role="img" aria-label={`Bar chart of minutes read per day for the last ${range} days`}>
            {ticks.map((t) => (
              <g key={t}>
                <line x1={padL} x2={W} y1={y(t)} y2={y(t)} stroke="var(--border)" strokeWidth={1} />
                <text x={padL - 8} y={y(t) + 4} textAnchor="end" fontSize={10} fill="var(--muted-foreground)">
                  {t}
                </text>
              </g>
            ))}
            {/* goal reference */}
            <line x1={padL} x2={W} y1={y(goal)} y2={y(goal)} stroke="var(--muted-foreground)" strokeWidth={1.5} strokeDasharray="4 4" opacity={0.7} />
            <text x={W - 2} y={y(goal) - 5} textAnchor="end" fontSize={10} fill="var(--muted-foreground)">
              goal {goal} min
            </text>
            {days.map((d, i) => {
              const x = padL + i * slot + (slot - barW) / 2
              const h = Math.max(d.minutes > 0 ? 3 : 0, 8 + plotH - y(d.minutes))
              return (
                <g key={d.key} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onTouchStart={() => setHover(i)}>
                  {/* oversized hit target */}
                  <rect x={padL + i * slot} y={0} width={slot} height={H - padB} fill="transparent" />
                  {h > 0 && (
                    <path
                      d={`M${x},${8 + plotH} v${-(h - Math.min(4, h))} q0,-${Math.min(4, h)} ${Math.min(4, barW / 2)},-${Math.min(4, h)} h${barW - 2 * Math.min(4, barW / 2)} q${Math.min(4, barW / 2)},0 ${Math.min(4, barW / 2)},${Math.min(4, h)} v${h - Math.min(4, h)} z`}
                      fill="var(--primary)"
                      opacity={hover === null || hover === i ? 1 : 0.45}
                    />
                  )}
                  {(i % 7 === range % 7 || i === days.length - 1) && (
                    <text x={padL + i * slot + slot / 2} y={H - 6} textAnchor="middle" fontSize={10} fill="var(--muted-foreground)">
                      {i === days.length - 1 ? 'Today' : d.label}
                    </text>
                  )}
                </g>
              )
            })}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute -translate-x-1/2 rounded-lg border bg-popover px-2.5 py-1.5 text-xs shadow-md"
              style={{ left: `${((padL + hover * slot + slot / 2) / W) * 100}%`, top: 0 }}
            >
              <div className="font-medium">{days[hover].date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
              <div className="text-muted-foreground tabular-nums">
                {days[hover].minutes} min{days[hover].minutes >= goal ? ' · goal met' : ''}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
