// Fingerprint of a production build (Issue #84): proves before a deploy that dist/ is what
// `npm run build:production` made, from the code and configuration that are here now.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/** Everything that decides what the build contains. */
export const SOURCES = ['src', 'public', 'index.html', 'vite.config.ts', 'package-lock.json', '.env.production']

/** One hash of the names and contents of files and folders; null when any of them is missing. */
export function hashFiles(root, paths) {
  if (!paths.every((path) => existsSync(join(root, path)))) return null
  const files = paths
    .flatMap((path) =>
      statSync(join(root, path)).isDirectory()
        ? readdirSync(join(root, path), { recursive: true }).map((file) => join(path, file))
        : [path],
    )
    .filter((file) => statSync(join(root, file)).isFile())
    .sort()
  const hash = createHash('sha256')
  for (const file of files) {
    const content = readFileSync(join(root, file))
    hash.update(`${file}\0${content.length}\0`).update(content)
  }
  return hash.digest('hex')
}
