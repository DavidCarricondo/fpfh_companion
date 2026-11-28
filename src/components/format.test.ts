import { describe, expect, it } from 'vitest'
import { formatPages, formatRange } from './format'

describe('format', () => {
  it('formatPages agrupa páginas seguidas', () => {
    expect(formatPages(76)).toBe('p. 76')
    expect(formatPages([70, 71])).toBe('p. 70–71')
    expect(formatPages([70, 71, 72])).toBe('p. 70–72')
    expect(formatPages([23, 94])).toBe('p. 23, 94')
    expect(formatPages([59, 60, 94])).toBe('p. 59–60, 94')
  })
  it('formatRange', () => {
    expect(formatRange([7, 7])).toBe('7')
    expect(formatRange([41, 45])).toBe('41–45')
  })
})
