import { db, type ReadingDay } from './db'

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

async function bump(bookId: string, patch: { seconds?: number; pages?: number; chars?: number }) {
  const date = dayKey()
  const key = `${date}|${bookId}`
  await db.transaction('rw', db.days, async () => {
    const row = (await db.days.get(key)) ?? { key, date, bookId, seconds: 0, pages: 0, chars: 0 }
    row.seconds += patch.seconds ?? 0
    row.pages += patch.pages ?? 0
    row.chars += patch.chars ?? 0
    await db.days.put(row)
  })
}

export const recordTime = (bookId: string, seconds: number) => bump(bookId, { seconds })
export const recordPage = (bookId: string) => bump(bookId, { pages: 1 })

/** Average seconds per page from the last 60 days (falls back to a typical 75 s). */
export async function secondsPerPage(): Promise<number> {
  const since = dayKey(new Date(Date.now() - 60 * 86_400_000))
  const rows = await db.days.where('date').aboveOrEqual(since).toArray()
  const secs = rows.reduce((a, r) => a + r.seconds, 0)
  const pages = rows.reduce((a, r) => a + r.pages, 0)
  if (pages < 15 || secs < 300) return 75
  return Math.min(600, Math.max(12, secs / pages))
}

export function formatDuration(seconds: number): string {
  const m = Math.round(seconds / 60)
  if (m < 1) return '< 1 min'
  if (m < 60) return `${m} min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? `${h} h ${r} min` : `${h} h`
}

export interface Summary {
  days: ReadingDay[]
  byDate: Map<string, number> // seconds per day
  streak: number
  longestStreak: number
  todaySeconds: number
  totalSeconds: number
  totalPages: number
  secondsPerPage: number
}

export function summarize(rows: ReadingDay[]): Summary {
  const byDate = new Map<string, number>()
  let totalSeconds = 0
  let totalPages = 0
  for (const r of rows) {
    byDate.set(r.date, (byDate.get(r.date) ?? 0) + r.seconds)
    totalSeconds += r.seconds
    totalPages += r.pages
  }
  const read = (d: Date) => (byDate.get(dayKey(d)) ?? 0) >= 60
  // current streak: today counts if read, otherwise start from yesterday
  let streak = 0
  const d = new Date()
  if (!read(d)) d.setDate(d.getDate() - 1)
  while (read(d)) {
    streak++
    d.setDate(d.getDate() - 1)
  }
  // longest streak
  const dates = [...byDate.entries()].filter(([, s]) => s >= 60).map(([k]) => k).sort()
  let longest = 0
  let run = 0
  let prev: number | null = null
  for (const k of dates) {
    const t = new Date(`${k}T12:00:00`).getTime()
    run = prev !== null && Math.round((t - prev) / 86_400_000) === 1 ? run + 1 : 1
    longest = Math.max(longest, run)
    prev = t
  }
  return {
    days: rows,
    byDate,
    streak,
    longestStreak: longest,
    todaySeconds: byDate.get(dayKey()) ?? 0,
    totalSeconds,
    totalPages,
    secondsPerPage: totalPages ? totalSeconds / totalPages : 0,
  }
}
