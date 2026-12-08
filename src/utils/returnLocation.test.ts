import { describe, expect, it } from 'vitest'
import { getReturnTo, isReturnToResults, returnState } from './returnLocation'

describe('returnState', () => {
  it('stores the path and query of the page the user leaves', () => {
    expect(returnState({ pathname: '/marketplace', search: '?category=home&page=2' })).toEqual({
      from: { pathname: '/marketplace', search: '?category=home&page=2' },
    })
  })
})

describe('getReturnTo', () => {
  it('returns to the exact results the user came from (filters, search, page)', () => {
    const state = returnState({
      pathname: '/marketplace',
      search: '?query=kurtka&category=fashion&sortBy=price-asc&page=2',
    })

    expect(getReturnTo(state)).toBe('/marketplace?query=kurtka&category=fashion&sortBy=price-asc&page=2')
  })

  it('uses the given fallback without valid state (login → home, Issue #24)', () => {
    expect(getReturnTo(undefined, '/')).toBe('/')
    expect(getReturnTo({ from: { pathname: '//evil.example', search: '' } }, '/')).toBe('/')
    expect(getReturnTo(returnState({ pathname: '/favorites', search: '' }), '/')).toBe('/favorites')
  })

  it('returns to HOME when the user came from there', () => {
    expect(getReturnTo(returnState({ pathname: '/', search: '' }))).toBe('/')
  })

  it.each([
    ['no state (direct link)', null],
    ['undefined state', undefined],
    ['a string', '/marketplace'],
    ['an object without from', { other: true }],
    ['from without a pathname', { from: { search: '?a=1' } }],
    ['a non-string search', { from: { pathname: '/marketplace', search: 5 } }],
    ['a relative path', { from: { pathname: 'marketplace', search: '' } }],
    ['a protocol-relative URL', { from: { pathname: '//evil.example', search: '' } }],
    ['a backslash trick', { from: { pathname: '/\\evil.example', search: '' } }],
    ['a full URL', { from: { pathname: 'https://evil.example/', search: '' } }],
    ['a search without "?"', { from: { pathname: '/marketplace', search: 'page=2' } }],
    // Browsers strip tab/newline while parsing, so "/\t/evil" becomes "//evil" (another host).
    ['a tab before a second slash', { from: { pathname: '/\t/evil.example', search: '' } }],
    ['a newline before a second slash', { from: { pathname: '/\n/evil.example', search: '' } }],
    ['a backslash later in the path', { from: { pathname: '/a\\b', search: '' } }],
    ['a control character in the search', { from: { pathname: '/marketplace', search: '?a=\n' } }],
  ])('falls back to /marketplace for %s', (_, state) => {
    expect(getReturnTo(state)).toBe('/marketplace')
  })
})

describe('isReturnToResults', () => {
  it('recognises the marketplace results', () => {
    expect(isReturnToResults('/marketplace')).toBe(true)
    expect(isReturnToResults('/marketplace?category=home')).toBe(true)
  })

  it('does not treat other pages as results', () => {
    expect(isReturnToResults('/')).toBe(false)
    expect(isReturnToResults('/marketplace-old')).toBe(false)
  })
})
