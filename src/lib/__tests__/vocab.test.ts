import { describe, expect, it } from 'vitest'
import type { VocabWord } from '../db'
import { schedule } from '../vocab'

const card = (over: Partial<VocabWord> = {}): VocabWord => ({
  id: 'x', word: 'sanguine', definition: 'optimistic', createdAt: 0, due: 0, interval: 0, ease: 2.5, reps: 0, updatedAt: 0, ...over,
})

describe('spaced repetition', () => {
  it('grows intervals on good answers', () => {
    const first = schedule(card(), 'good')
    expect(first.interval).toBe(1)
    const second = schedule(card({ ...first } as VocabWord), 'good')
    expect(second.interval).toBe(6)
  })
  it('resets on again and lowers ease', () => {
    const r = schedule(card({ reps: 3, interval: 15, ease: 2.5 }), 'again')
    expect(r.interval).toBe(0)
    expect(r.ease).toBeLessThan(2.5)
  })
})
