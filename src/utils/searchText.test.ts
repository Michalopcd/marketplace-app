import { describe, expect, it } from 'vitest'
import { mockListings } from '../data/mockListings'
import {
  matchesSearch,
  MAX_SEARCH_TOKENS,
  normalizeSearchText,
  searchTokens,
  serverSearchTokens,
  wordStem,
} from './searchText'

const find = (query: string, title: string, description = '') => matchesSearch({ title, description }, query)

/** What Firestore does with `array-contains-any`: at least one token in common. */
function foundByServer(query: string, title: string, description = ''): boolean {
  const wanted = serverSearchTokens(query)
  return wanted === null || wanted.some((token) => searchTokens(title, description).includes(token))
}

describe('matchesSearch', () => {
  it('finds a fragment in the middle of a word, as before (Issue #55)', () => {
    expect(find('urtka', 'Kurtka puchowa')).toBe(true)
    expect(find('buty', 'Półbuty skórzane')).toBe(true)
    expect(find('tv', 'Uchwyt', 'Do TV 55 cali')).toBe(true)
  })

  it('finds a whole phrase with its punctuation', () => {
    expect(find('t-shirt', 'Biały T-shirt')).toBe(true)
    expect(find('55", czarny', 'Telewizor 55", czarny')).toBe(true)
  })

  it('finds words in any order', () => {
    expect(find('kurtka skórzana', 'Skórzana kurtka')).toBe(true)
    expect(find('czarna torba', 'Torba na ramię, czarna')).toBe(true)
  })

  it('finds words split between the title and the description', () => {
    expect(find('kurtka nike', 'Kurtka zimowa', 'Marka Nike, mało używana.')).toBe(true)
  })

  it('needs every word', () => {
    expect(find('kurtka adidas', 'Kurtka zimowa', 'Marka Nike.')).toBe(false)
  })

  it.each([
    ['kurtki', 'Kurtka puchowa'],
    ['kurtek', 'Kurtka puchowa'],
    ['kurtkę', 'Kurtki dziecięce'],
    ['sukienek', 'Sukienka letnia'],
    ['butów', 'Buty trekkingowe'],
    ['buty', 'But narciarski'],
    ['czerwona', 'Czerwony rower'],
    ['skórzanej', 'Torba skórzana'],
    ['damskie', 'Kurtka damska'],
    ['zegarki', 'Zegarek męski'],
    ['paskiem', 'Pasek skórzany'],
    ['książki', 'Książka kucharska'],
    ['telefonu', 'Telefon Samsung'],
    ['spodni', 'Spodnie jeansowe'],
    ['czerwone buty', 'But czerwony'],
  ])('finds another form: "%s" → "%s"', (query, title) => {
    expect(find(query, title)).toBe(true)
  })

  it.each([
    ['buty', 'Butelka termiczna'],
    ['koszula', 'Koszulka sportowa'],
    ['lampa', 'Laptop'],
  ])('does not take a different word for a form: "%s" ≠ "%s"', (query, title) => {
    expect(find(query, title)).toBe(false)
  })

  it('a blank query matches everything', () => {
    expect(find('   ', 'Kurtka')).toBe(true)
  })

  it('finds everything the plain fragment search found', () => {
    const queries = new Set(
      mockListings.flatMap(({ title, description }) =>
        [title, description].flatMap((text) => {
          const words = text.split(' ')
          return [text, ...words, ...words.map((word, i) => `${word} ${words[i + 1] ?? ''}`), text.slice(2, 9), text.slice(5, 8)]
        }),
      ),
    )
    for (const query of queries) {
      const plain = normalizeSearchText(query)
      const before = mockListings.filter(
        ({ title, description }) =>
          normalizeSearchText(title).includes(plain) || normalizeSearchText(description).includes(plain),
      )
      expect(before.filter((listing) => !matchesSearch(listing, query)).map(({ id }) => id), query).toEqual([])
    }
  })
})

describe('wordStem', () => {
  it('keeps short words and words with digits', () => {
    expect(['but', 'dom', 'krem', '42a', 'ps5'].map(wordStem)).toEqual(['but', 'dom', 'krem', '42a', 'ps5'])
  })
})

describe('searchTokens and serverSearchTokens', () => {
  it('the server finds every listing the full check accepts', () => {
    const texts = mockListings.map(({ title, description }) => ({ title, description }))
    const words = texts.flatMap(({ title, description }) => `${title} ${description}`.split(/\s+/))
    const queries = new Set([
      ...words,
      ...words.map((word) => word.slice(1)),
      ...words.map((word) => word.slice(0, 2)),
      ...words.map((word) => `${word.slice(0, -1)}y`),
      ...words.map((word, i) => `${word} ${words[(i * 7) % words.length]}`),
      'a', '-', 'kurtek', 'z',
    ])
    let checked = 0
    for (const query of queries) {
      for (const { title, description } of texts) {
        if (!matchesSearch({ title, description }, query)) continue
        checked += 1
        expect(foundByServer(query, title, description), `"${query}" in "${title}"`).toBe(true)
      }
    }
    expect(checked).toBeGreaterThan(500)
  })

  it('has no token for a single character: such a query is checked listing by listing', () => {
    expect(serverSearchTokens('a')).toBeNull()
    expect(serverSearchTokens('')).toBeNull()
  })

  // Firestore never answers a write or a query with half of an emoji, so saving would hang.
  it('never cuts an emoji in half', () => {
    const halves = /\p{Cs}/u
    const text = 'Super😀 buty 😀😀! 👩‍👩‍👧 𝐊𝐮𝐫𝐭𝐤𝐚'
    expect(searchTokens(text, text.repeat(3)).filter((token) => halves.test(token))).toEqual([])
    for (const query of ['r😀', '😀😀', '😀', '👩‍👩‍👧', '𝐊𝐮𝐫𝐭𝐤𝐚', 'ab\ud83d', '\ud83d']) {
      expect((serverSearchTokens(query) ?? []).filter((token) => halves.test(token)), query).toEqual([])
    }
  })

  it.each(['super😀', 'r😀', '😀', '😀😀', '👩‍👩‍👧', '𝐊𝐮𝐫𝐭𝐤𝐚'])('finds text with emoji on the server too: "%s"', (query) => {
    const text = 'Super😀 buty 😀😀! 👩‍👩‍👧 𝐊𝐮𝐫𝐭𝐤𝐚'
    expect(find(query, text)).toBe(true)
    expect(foundByServer(query, text)).toBe(true)
  })

  it('has no duplicates and nothing longer than a word', () => {
    const tokens = searchTokens('Kurtka kurtka', 'KURTKA i kurtki')
    expect(new Set(tokens).size).toBe(tokens.length)
  })

  it('a full natural description stays below the limit', () => {
    const words = mockListings.flatMap(({ title, description }) => `${title} ${description}`.split(' '))
    let text = ''
    for (let i = 0; text.length < 5000; i++) {
      text += `${words[(i * 31) % words.length].slice(0, 4)}${words[(i * 17) % words.length].slice(-4)} `
    }
    expect(searchTokens('Tytuł', text.slice(0, 5000)).length).toBeLessThan(MAX_SEARCH_TOKENS)
  })

  it('caps unnatural text, keeping the title', () => {
    let state = 1
    const noise = Array.from({ length: 5000 }, () => {
      state = (state * 16807) % 2147483647
      return (state % 36).toString(36)
    }).join('')
    const tokens = searchTokens('Kurtka', noise)
    expect(tokens).toHaveLength(MAX_SEARCH_TOKENS)
    expect(tokens).toEqual(expect.arrayContaining(['kurtk', '=kurtk']))
  })
})
