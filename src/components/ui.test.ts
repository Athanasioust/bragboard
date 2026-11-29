import { describe, expect, it } from 'vitest'
import { initial } from './ui'

describe('initial', () => {
  it('uppercases the first letter of the name', () => {
    expect(initial('stelios')).toBe('S')
    expect(initial('Konstantinos Papadopoulos')).toBe('K')
  })

  it('ignores leading spaces and handles accents and non-Latin names', () => {
    expect(initial('  ánna')).toBe('Á')
    expect(initial('στέλιος')).toBe('Σ')
  })

  it('falls back to "?" for an empty or missing name', () => {
    expect(initial('')).toBe('?')
    expect(initial('   ')).toBe('?')
    expect(initial(undefined)).toBe('?')
  })
})
