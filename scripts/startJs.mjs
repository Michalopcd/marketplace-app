// The JavaScript a built page loads before its first render (Issues #79 and #84).
import { readFileSync } from 'node:fs'
import { posix, join } from 'node:path'
import { gzipSync } from 'node:zlib'

/** The limit from Issue #79, for all files together after gzip. */
export const START_JS_LIMIT = 200_000

/** Only in Firestore's own code; Auth and the shared Firebase code do not contain it. */
const FIRESTORE_CODE = 'google.firestore.v1.Firestore'

const PAGE_SCRIPT = /<(?:script|link)\b[^>]*(?:src|href)="\/(assets\/[^"]+\.js)"/g
const STATIC_IMPORT = /(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{][^"'()]*?from\s*)?["'](\.{1,2}\/[^"']+\.js)["']/g

/**
 * The files named in dist/index.html (the entry and `modulepreload`) and everything they
 * import statically, at any depth. Files behind `import()` are loaded later and not included.
 */
export function startJs(dist) {
  const read = (file) => readFileSync(join(dist, file), 'utf8')
  const files = new Set([...read('index.html').matchAll(PAGE_SCRIPT)].map(([, file]) => file))
  for (const file of files) {
    for (const [, target] of read(file).matchAll(STATIC_IMPORT)) {
      files.add(posix.join(posix.dirname(file), target))
    }
  }
  return [...files].map((file) => ({
    file,
    gzip: gzipSync(read(file), { level: 9 }).length,
    hasFirestore: read(file).includes(FIRESTORE_CODE),
  }))
}

/** What is wrong with the files of `startJs`; empty when nothing is. */
export function startJsProblems(files) {
  const total = files.reduce((sum, { gzip }) => sum + gzip, 0)
  return [
    ...(files.length === 0 ? ['Nie znaleziono skryptów w dist/index.html.'] : []),
    ...files.filter(({ hasFirestore }) => hasFirestore).map(({ file }) => `${file} zawiera Firestore, a powinien ładować się później.`),
    ...(total >= START_JS_LIMIT ? [`JavaScript na starcie ma ${total} B gzip, limit to ${START_JS_LIMIT} B.`] : []),
  ]
}
