// Messages of a failed dynamic `import()` in Chromium, Firefox and Safari.
const CHUNK_LOAD_ERROR = /dynamically imported module|Importing a module script failed/i

/**
 * True when a lazy page's code could not be downloaded (e.g. a lost connection
 * or a new deploy). Browsers cache the failed import, so only a full reload
 * tries again (RouteError, Issue #76).
 */
export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_LOAD_ERROR.test(error.message)
}
