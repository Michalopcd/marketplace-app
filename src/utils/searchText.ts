/**
 * Search of listings by title and description (Issues #55, #84). Pure and without imports, so
 * the seed script can use it too.
 *
 * Firestore has no text search: it can only find documents whose `searchTokens` list holds a
 * given token. So every listing stores the fragments of its words, a query asks for one fragment
 * of its longest word, and `matchesSearch` then checks the whole query in the app. The server may
 * therefore return a few listings too many, but never misses one that `matchesSearch` accepts.
 */

/** Ł and ł have no Unicode decomposition, so NFD alone keeps them. */
const STROKED_L = /ł/g

/** Half of an emoji, e.g. left by a length limit. Firestore never answers a request with one. */
const HALF_CHARACTER = /\p{Cs}/gu

/**
 * Search form of a text (Issue #55): trimmed, single-spaced, lower case and without diacritics,
 * so "zolw" finds "Żółw" and "skorzana" finds "skórzana".
 */
export function normalizeSearchText(text: string): string {
  return text
    .replace(HALF_CHARACTER, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(STROKED_L, 'l')
}

/** Endings of Polish nouns and adjectives without diacritics, longest first. */
const ENDINGS = [
  'iego', 'iemu',
  'ami', 'ach', 'owi', 'ego', 'emu', 'ymi', 'imi', 'ych', 'ich', 'iej', 'iem',
  'ow', 'om', 'em', 'ie', 'ej', 'ym', 'im',
  'a', 'e', 'i', 'o', 'u', 'y',
]
const MIN_STEM = 3
const MAX_STEM = 40

/**
 * A word without its ending, so forms of one word meet: "kurtka", "kurtki" and "kurtek" are all
 * "kurtk". Only endings change, so forms with another change inside ("ręka" – "ręce") do not meet.
 */
export function wordStem(word: string): string {
  if (/\d/.test(word)) return word
  // The "e" that appears without an ending: kurtek – kurtka, zegarek – zegarki.
  if (word.length >= 5 && word.endsWith('ek')) return `${word.slice(0, -2)}k`
  const ending = ENDINGS.find((end) => word.endsWith(end) && word.length - end.length >= MIN_STEM)
  return ending === undefined ? word : word.slice(0, -ending.length)
}

/** The words of a normalized text, without punctuation. */
const lettersOnly = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

const stemsOf = (text: string) => lettersOnly(text).map(wordStem)

/**
 * Every word of the query is somewhere in the title or the description, in any order: as a
 * fragment ("urtka" finds "kurtka") or as another form of a word ("kurtki" finds "kurtka").
 */
export function matchesSearch(
  { title, description }: { title: string; description: string },
  query: string,
): boolean {
  const words = normalizeSearchText(query).split(' ').filter(Boolean)
  if (words.length === 0) return true

  const text = `${normalizeSearchText(title)} ${normalizeSearchText(description)}`
  let stems: Set<string> | null = null
  return words.every((word) => {
    if (text.includes(word)) return true
    const wanted = stemsOf(word)
    if (wanted.length === 0) return false
    stems ??= new Set(stemsOf(text))
    return wanted.every((stem) => stems?.has(stem))
  })
}

/** Whole characters: slicing a string directly could cut an emoji in half. */
const characters = (text: string) => Array.from(text)

/** Fragment lengths kept in `searchTokens`: 5 makes long words precise, 2 finds "TV". */
const FRAGMENT_SIZES = [5, 3, 2]

/** Marks a stem, so it is not mistaken for a fragment. */
const stemToken = (stem: string) => `=${characters(stem).slice(0, MAX_STEM).join('')}`

/**
 * The most tokens of one listing (also in `firestore.rules`). Firestore allows 40 000 index
 * entries per document and every token takes one in each of four indexes. A natural text of
 * 5000 characters has up to about 3500; only longer random text loses its last fragments.
 */
export const MAX_SEARCH_TOKENS = 4000

/** Everything a listing can be found by, the title first. */
export function searchTokens(title: string, description: string): string[] {
  const tokens = new Set<string>()
  for (const text of [normalizeSearchText(title), normalizeSearchText(description)]) {
    for (const stem of stemsOf(text)) tokens.add(stemToken(stem))
    for (const word of text.split(' ').map(characters)) {
      for (const size of FRAGMENT_SIZES) {
        for (let i = 0; i + size <= word.length; i++) tokens.add(word.slice(i, i + size).join(''))
      }
    }
  }
  return [...tokens].slice(0, MAX_SEARCH_TOKENS)
}

const longest = (words: readonly string[]) =>
  words.reduce((best, word) => (word.length > best.length ? word : best), '')

/**
 * The tokens to ask Firestore for (any of them): a fragment of the longest word of the query and
 * its stem. `null` when no word has two characters – then only `matchesSearch` can decide.
 */
export function serverSearchTokens(query: string): string[] | null {
  const word = longest(normalizeSearchText(query).split(' '))
  const letters = characters(word)
  const size = FRAGMENT_SIZES.find((length) => length <= letters.length)
  if (size === undefined) return null

  const stem = longest(stemsOf(word))
  const fragment = letters.slice(0, size).join('')
  return stem === '' ? [fragment] : [fragment, stemToken(stem)]
}
