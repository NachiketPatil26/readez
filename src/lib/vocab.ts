import { db, uuid, type VocabWord } from './db'

const DAY = 86_400_000

export async function saveWord(w: { word: string; definition: string; pos?: string; context?: string; bookId?: string; bookTitle?: string }) {
  const existing = await db.vocab.where('word').equals(w.word).first()
  const now = Date.now()
  if (existing && !existing.deleted) {
    await db.vocab.update(existing.id, { context: w.context ?? existing.context, updatedAt: now })
    return { id: existing.id, duplicate: true }
  }
  const id = existing?.id ?? uuid()
  await db.vocab.put({ id, ...w, createdAt: now, updatedAt: now, due: now, interval: 0, ease: 2.5, reps: 0, deleted: false })
  return { id, duplicate: false }
}

export type Grade = 'again' | 'hard' | 'good' | 'easy'

/** SM-2 style scheduling (simplified). */
export function schedule(card: VocabWord, grade: Grade): Partial<VocabWord> {
  const now = Date.now()
  let { ease, interval, reps } = card
  if (grade === 'again') {
    reps = 0
    interval = 0
    ease = Math.max(1.3, ease - 0.2)
    return { ease, interval, reps, due: now + 60_000 * 5, updatedAt: now }
  }
  reps += 1
  if (grade === 'hard') ease = Math.max(1.3, ease - 0.15)
  if (grade === 'easy') ease += 0.15
  if (reps === 1) interval = grade === 'easy' ? 3 : 1
  else if (reps === 2) interval = grade === 'hard' ? 3 : 6
  else interval = Math.round(interval * (grade === 'hard' ? 1.2 : grade === 'easy' ? ease * 1.3 : ease))
  return { ease, interval, reps, due: now + interval * DAY, updatedAt: now }
}

export const nextLabel = (card: VocabWord, grade: Grade) => {
  const d = schedule(card, grade)
  if (!d.interval) return '5 min'
  return d.interval === 1 ? '1 day' : d.interval! < 30 ? `${d.interval} days` : `${Math.round(d.interval! / 30)} mo`
}

/** The sentence around a selection, for vocabulary context. */
export function sentenceAround(range: Range): string {
  const block = (range.startContainer.nodeType === 1 ? (range.startContainer as Element) : range.startContainer.parentElement)?.closest(
    'p, li, blockquote, dd, td, div, span.textLayer, .textLayer',
  )
  const text = (block?.textContent ?? '').replace(/\s+/g, ' ')
  const sel = range.toString().trim()
  const at = text.indexOf(sel)
  if (at < 0) return sel
  const start = Math.max(text.lastIndexOf('. ', at) + 2, text.lastIndexOf('? ', at) + 2, text.lastIndexOf('! ', at) + 2, 0)
  const ends = ['. ', '? ', '! '].map((p) => text.indexOf(p, at + sel.length)).filter((i) => i >= 0)
  const end = ends.length ? Math.min(...ends) + 1 : text.length
  return text.slice(start, Math.min(end, start + 300)).trim()
}
