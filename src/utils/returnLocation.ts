import { PATHS } from './paths'

/**
 * Where "Wróć do wyników" leads (Issue #14). The page the user leaves is passed
 * explicitly in React Router `state` by the product link, so filters, search,
 * sorting and `?page=` are kept. Without valid state (direct link, another tab)
 * the button falls back to the marketplace.
 */
export interface ReturnLocation {
  pathname: string
  search: string
}

export interface ReturnState {
  from: ReturnLocation
}

export function returnState({ pathname, search }: ReturnLocation): ReturnState {
  return { from: { pathname, search } }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/**
 * An in-app path: one leading "/" (never "//host" or "/\host"), and no backslash or
 * control character anywhere – browsers drop tab/newline while parsing, which would
 * turn "/\t/evil" into "//evil" (another host). Guards against open redirects.
 */
// eslint-disable-next-line no-control-regex -- control characters are exactly what is rejected
const hasControlCharacters = (text: string) => /[\u0000-\u001F\u007F]/.test(text)

const isInternalPath = (pathname: string) =>
  /^\/(?![/\\])[^\\]*$/.test(pathname) && !hasControlCharacters(pathname)

function isReturnState(state: unknown): state is ReturnState {
  if (!isRecord(state) || !isRecord(state.from)) return false
  const { pathname, search } = state.from
  return (
    typeof pathname === 'string' &&
    typeof search === 'string' &&
    isInternalPath(pathname) &&
    (search === '' || search.startsWith('?')) &&
    !hasControlCharacters(search)
  )
}

/**
 * `location.state` is untyped (it may come from anywhere), so it is validated here.
 * `fallback` is used without valid state: the marketplace for "Wróć do wyników",
 * the home page after login (Issue #24).
 */
export function getReturnTo(state: unknown, fallback: string = PATHS.marketplace): string {
  return isReturnState(state) ? state.from.pathname + state.from.search : fallback
}

/** "Wróć do wyników" only makes sense when going back to the marketplace list. */
export function isReturnToResults(to: string): boolean {
  const { pathname } = new URL(to, 'http://local')
  return pathname === PATHS.marketplace
}
