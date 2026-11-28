import { describe, expect, it } from 'vitest'
import { createUlid, ulid } from './ulid'

describe('ulid', () => {
  it('26 caracteres Crockford', () => {
    expect(ulid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  })

  it('codifica el tiempo y es monótono dentro del mismo milisegundo', () => {
    let t = 1_700_000_000_000
    const next = createUlid({ now: () => t, random: () => Array(16).fill(31) as number[] })
    const a = next()
    expect(() => next()).toThrow(/desbordamiento/)
    t++
    const b = next()
    expect(b > a).toBe(true)

    const gen = createUlid({ now: () => 5, random: () => Array(16).fill(0) as number[] })
    const ids = [gen(), gen(), gen()]
    expect(ids[0]!.slice(0, 10)).toBe('0000000005')
    expect([...ids].sort()).toEqual(ids)
    expect(ids[2]!.slice(-2)).toBe('02')
  })

  it('un reloj que retrocede no rompe el orden', () => {
    let t = 1000
    const gen = createUlid({ now: () => t, random: () => Array(16).fill(3) as number[] })
    const a = gen()
    t = 900
    const b = gen()
    expect(b > a).toBe(true)
  })
})
