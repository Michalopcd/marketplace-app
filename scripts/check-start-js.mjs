// `npm run check:start-js` (Issue #84), after a build: lists the JavaScript loaded on start and
// fails when it is over the limit or contains Firestore.
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { startJs, startJsProblems } from './startJs.mjs'

const dist = resolve(dirname(fileURLToPath(import.meta.url)), '..', process.argv[2] ?? 'dist')

try {
  const files = startJs(dist)
  for (const { file, gzip } of files) console.log(`${(gzip / 1000).toFixed(1).padStart(7)} kB  ${file}`)
  console.log(`${(files.reduce((sum, { gzip }) => sum + gzip, 0) / 1000).toFixed(1).padStart(7)} kB  razem (gzip)`)
  const problems = startJsProblems(files)
  for (const problem of problems) console.error(`[start-js] ${problem}`)
  process.exitCode = problems.length > 0 ? 1 : 0
} catch (error) {
  console.error(`[start-js] Najpierw zbuduj aplikację (npm run build): ${error.message}`)
  process.exitCode = 1
}
