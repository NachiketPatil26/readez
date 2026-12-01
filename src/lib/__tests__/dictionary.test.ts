import { describe, expect, it } from 'vitest'
import { normalizeWord, shardOf } from '../dictionary'

describe('dictionary helpers', () => {
  it('normalises selections to a lookup key', () => {
    expect(normalizeWord('“Running,”')).toBe('running')
    expect(normalizeWord("Holmes's")).toBe('holmes')
    expect(normalizeWord('  Ephemeral.  ')).toBe('ephemeral')
  })
  it('maps words to their data shard', () => {
    expect(shardOf('run')).toBe('ru')
    expect(shardOf('a')).toBe('a_')
    expect(shardOf('…')).toBe('_')
  })
})
