import { describe, expect, it } from 'vitest'
import { computeXray } from '../reader/xray'

describe('computeXray', () => {
  it('finds recurring names but not sentence-initial words', () => {
    const text = 'The man met Holmes. Then Watson spoke to Holmes about Baker Street. Watson and Holmes left Baker Street. Later, Watson wrote. I saw Watson again. Baker Street was quiet.'
    const terms = computeXray([text]).map((x) => x.term)
    expect(terms).toContain('Holmes')
    expect(terms).toContain('Watson')
    expect(terms).toContain('Baker Street')
    expect(terms).not.toContain('The')
    expect(terms).not.toContain('Later')
  })
})
